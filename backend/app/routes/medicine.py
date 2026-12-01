import csv
import io
import os
import re
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.core.config import settings
from app.core.database import get_database
from app.models.batch import BatchCreate, BatchResponse, BatchStatus
from app.models.medicine import MedicineCreate, MedicineResponse
from app.models.user import UserRole
from app.routes.auth import get_approved_user, log_activity, require_role
from app.services.qr_service import QRService
from app.services.realtime_service import realtime_manager

router = APIRouter()


@router.post("/catalog", response_model=MedicineResponse, status_code=status.HTTP_201_CREATED)
async def create_medicine(
    med: MedicineCreate,
    user: dict = Depends(require_role([UserRole.MANUFACTURER])),
):
    db = get_database()

    existing = await db.medicines.find_one({"sku": med.sku})
    if existing:
        raise HTTPException(status_code=400, detail=f"Medicine SKU '{med.sku}' already exists.")

    med_dict = med.model_dump()
    med_dict["manufacturer_id"] = str(user["_id"])
    med_dict["created_at"] = datetime.now(timezone.utc)

    result = await db.medicines.insert_one(med_dict)
    med_dict["_id"] = str(result.inserted_id)

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="MEDICINE_CATALOG_CREATE",
        details=f"Created medicine listing: {med.name} (SKU: {med.sku})",
        user_id=str(user["_id"]),
    )
    return med_dict


@router.post("/catalog/{sku}/reference-image")
async def upload_medicine_reference_image(
    sku: str,
    file: UploadFile = File(...),
    user: dict = Depends(require_role([UserRole.MANUFACTURER, UserRole.REGULATOR])),
):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded reference file must be an image.")

    db = get_database()
    medicine = await db.medicines.find_one({"sku": sku})
    if not medicine:
        raise HTTPException(status_code=404, detail=f"Medicine SKU '{sku}' not found.")

    if user["role"] == UserRole.MANUFACTURER and medicine.get("manufacturer_id") != str(user["_id"]):
        raise HTTPException(status_code=403, detail="You can only upload reference images for your own catalog items.")

    safe_sku = re.sub(r"[^A-Za-z0-9_-]", "_", sku)
    ext = os.path.splitext(file.filename or "ref.png")[1].lower() or ".png"
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        ext = ".png"

    ref_dir = os.path.join(settings.UPLOAD_DIR, "references")
    os.makedirs(ref_dir, exist_ok=True)
    ref_path = os.path.join(ref_dir, f"{safe_sku}{ext}")

    contents = await file.read()
    with open(ref_path, "wb") as f:
        f.write(contents)

    await db.medicines.update_one({"sku": sku}, {"$set": {"package_image_url": ref_path}})

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="REFERENCE_IMAGE_UPLOADED",
        details=f"Uploaded real reference packaging image for SKU {sku}",
        user_id=str(user["_id"]),
    )
    return {"message": f"Reference package image saved for {sku}.", "package_image_url": ref_path}


@router.get("/catalog", response_model=List[MedicineResponse])
async def list_catalog():
    db = get_database()
    catalog = []
    async for item in db.medicines.find():
        item["_id"] = str(item["_id"])
        catalog.append(item)
    return catalog


async def generate_batch_serials_and_qrs(batch_num: str, sku: str, quantity: int) -> List[str]:
    db = get_database()
    serials = []
    scans_to_insert = []

    for i in range(1, quantity + 1):
        serial = f"MC-{sku}-{batch_num}-{i:04d}"
        serials.append(serial)
        scans_to_insert.append(
            {
                "serial_number": serial,
                "batch_number": batch_num,
                "sku": sku,
                "scan_count": 0,
                "locations": [],
                "timestamps": [],
                "last_scanned": None,
                "status": "Authentic",
                "is_anomaly": False,
            }
        )

    if scans_to_insert:
        await db.scans.insert_many(scans_to_insert)

    return serials


@router.post("/batches", response_model=BatchResponse, status_code=status.HTTP_201_CREATED)
async def create_batch(
    batch: BatchCreate,
    user: dict = Depends(require_role([UserRole.MANUFACTURER])),
):
    db = get_database()

    if await db.batches.find_one({"batch_number": batch.batch_number}):
        raise HTTPException(status_code=400, detail=f"Batch number '{batch.batch_number}' already registered.")

    med = await db.medicines.find_one({"sku": batch.medicine_sku})
    if not med:
        raise HTTPException(status_code=404, detail=f"Medicine SKU '{batch.medicine_sku}' does not exist in catalog.")

    batch_dict = batch.model_dump()
    batch_dict["manufacturer_id"] = str(user["_id"])
    batch_dict["status"] = BatchStatus.ACTIVE
    batch_dict["created_at"] = datetime.now(timezone.utc)

    serials = await generate_batch_serials_and_qrs(batch.batch_number, batch.medicine_sku, batch.quantity)
    batch_dict["serial_numbers"] = serials

    result = await db.batches.insert_one(batch_dict)
    batch_dict["_id"] = str(result.inserted_id)

    await realtime_manager.broadcast(
        "BATCH_CREATED",
        {
            "batch_number": batch.batch_number,
            "medicine_sku": batch.medicine_sku,
            "quantity": batch.quantity,
            "manufacturer": user["username"],
        },
        roles={UserRole.REGULATOR.value},
        user_ids={str(user["_id"])},
    )

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="BATCH_CREATE",
        details=f"Created batch {batch.batch_number} with {batch.quantity} serialized units for SKU {batch.medicine_sku}",
        user_id=str(user["_id"]),
    )
    return batch_dict


@router.post("/batches/bulk-csv", status_code=status.HTTP_201_CREATED)
async def bulk_upload_batches(
    file: UploadFile = File(...),
    user: dict = Depends(require_role([UserRole.MANUFACTURER])),
):
    db = get_database()
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")

    contents = await file.read()
    decoded = contents.decode("utf-8")
    csv_reader = csv.DictReader(io.StringIO(decoded))

    created_batches = []
    errors = []

    for row_idx, row in enumerate(csv_reader):
        try:
            batch_num = row.get("batch_number")
            sku = row.get("medicine_sku")
            quantity_str = row.get("quantity")
            mfg_date_str = row.get("manufacture_date")
            exp_date_str = row.get("expiry_date")

            if not all([batch_num, sku, quantity_str, mfg_date_str, exp_date_str]):
                raise ValueError("Missing columns.")

            qty = int(quantity_str)
            mfg_dt = datetime.strptime(mfg_date_str.strip(), "%Y-%m-%d")
            exp_dt = datetime.strptime(exp_date_str.strip(), "%Y-%m-%d")

            if await db.batches.find_one({"batch_number": batch_num}):
                errors.append(f"Row {row_idx + 1}: Batch number '{batch_num}' already registered.")
                continue

            if not await db.medicines.find_one({"sku": sku}):
                errors.append(f"Row {row_idx + 1}: SKU '{sku}' not found in catalog.")
                continue

            serials = await generate_batch_serials_and_qrs(batch_num, sku, qty)

            batch_dict = {
                "batch_number": batch_num,
                "medicine_sku": sku,
                "quantity": qty,
                "manufacture_date": mfg_dt,
                "expiry_date": exp_dt,
                "price_discrepancy_percent": float(row.get("price_discrepancy_percent") or 0.0),
                "transit_temp_anomaly": str(row.get("transit_temp_anomaly", "")).lower() in ("1", "true", "yes"),
                "manufacturer_id": str(user["_id"]),
                "status": BatchStatus.ACTIVE,
                "created_at": datetime.now(timezone.utc),
                "serial_numbers": serials,
            }

            result = await db.batches.insert_one(batch_dict)
            batch_dict["_id"] = str(result.inserted_id)
            created_batches.append(batch_dict["batch_number"])

        except Exception as e:
            errors.append(f"Row {row_idx + 1}: {str(e)}")

    if len(created_batches) == 0:
        raise HTTPException(status_code=400, detail={"message": "No batches created.", "errors": errors})

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="BATCH_BULK_UPLOAD",
        details=f"Uploaded batches: {', '.join(created_batches)}",
        user_id=str(user["_id"]),
    )

    return {
        "message": f"Successfully created {len(created_batches)} batches.",
        "created_batches": created_batches,
        "errors": errors,
    }


@router.get("/batches", response_model=List[BatchResponse])
async def list_batches(user: dict = Depends(get_approved_user)):
    db = get_database()
    query = {}
    if user["role"] == UserRole.MANUFACTURER:
        query = {"manufacturer_id": str(user["_id"])}

    batches = []
    async for b in db.batches.find(query):
        b["_id"] = str(b["_id"])
        batches.append(b)
    return batches


@router.get("/batches/{batch_num}")
async def get_batch_details(batch_num: str, user: dict = Depends(get_approved_user)):
    db = get_database()
    batch = await db.batches.find_one({"batch_number": batch_num})
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")

    batch["_id"] = str(batch["_id"])
    qrs = []
    for s in batch["serial_numbers"][:50]:
        qrs.append({"serial": s, "qr_base64": QRService.generate_qr_base64(s)})

    return {
        "batch": batch,
        "qrs": qrs,
        "total_qrs_count": len(batch["serial_numbers"]),
    }


@router.get("/batches/{batch_num}/serials/{serial}/qr-download")
async def get_qr_download(batch_num: str, serial: str, user: dict = Depends(get_approved_user)):
    db = get_database()
    batch = await db.batches.find_one({"batch_number": batch_num, "serial_numbers": serial})
    if not batch:
        raise HTTPException(status_code=404, detail="Serial not found in specified batch.")

    qr_base64 = QRService.generate_qr_base64(serial)
    return {"serial": serial, "qr_base64": qr_base64}
