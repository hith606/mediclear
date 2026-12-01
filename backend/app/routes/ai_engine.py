import io
from datetime import datetime, timezone
from typing import Optional

import pandas as pd
from bson import ObjectId
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.core.database import get_database
from app.models.user import UserRole
from app.routes.auth import log_activity, require_role
from app.services.ai_service import AIService, calculate_haversine_distance
from app.services.notification_service import NotificationService
from app.services.realtime_service import realtime_manager

router = APIRouter()


class ScanVerificationRequest(BaseModel):
    serial_number: str
    location_name: str
    latitude: float
    longitude: float


class PredictRiskRequest(BaseModel):
    supplier_rating: float
    price_discrepancy_percent: float
    transit_temp_anomaly: bool
    failed_scans: int


class ReportStatusUpdate(BaseModel):
    status: str  # "Pending Investigation", "Under Review", "Confirmed Counterfeit", "False Alarm"


@router.post("/scan-verify")
async def verify_serial_ai(req: ScanVerificationRequest):
    db = get_database()
    now = datetime.now(timezone.utc)

    scan_ledger = await db.scans.find_one({"serial_number": req.serial_number})
    if not scan_ledger:
        report_id = f"REP-{ObjectId()}"[:15].upper()
        report_doc = {
            "report_id": report_id,
            "serial_number": req.serial_number,
            "medicine_name": "Unregistered Product",
            "batch_number": "UNKNOWN",
            "reporter_role": "Consumer",
            "location_name": req.location_name,
            "latitude": req.latitude,
            "longitude": req.longitude,
            "description": "Invalid/Unregistered QR Serial scanned.",
            "risk_level": "Critical",
            "status": "Confirmed Counterfeit",
            "created_at": now,
        }
        await db.counterfeit_reports.insert_one(report_doc)

        regulator_emails = [r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})]
        await NotificationService.send_security_alert(
            regulator_emails,
            subject="CRITICAL ALERT: Unregistered QR Code Scanned",
            body=(
                f"An unregistered QR serial number ({req.serial_number}) was scanned at {req.location_name} "
                f"({req.latitude}, {req.longitude}). Verification failed."
            ),
        )

        await realtime_manager.broadcast(
            "ANOMALY_DETECTED",
            {
                "report_id": report_id,
                "serial_number": req.serial_number,
                "location_name": req.location_name,
                "risk_level": "Critical",
                "reason": "Unregistered QR Serial scanned",
            },
            roles={UserRole.REGULATOR.value},
        )

        return {
            "status": "Counterfeit / Invalid",
            "is_anomaly": True,
            "confidence_score": 100.0,
            "reason": "QR Code was not issued by any registered manufacturer in this supply chain network.",
            "timeline": [],
        }

    batch = await db.batches.find_one({"batch_number": scan_ledger["batch_number"]})
    medicine = await db.medicines.find_one({"sku": scan_ledger["sku"]}) if batch else None

    is_expired = False
    if batch:
        expiry_dt = batch["expiry_date"]
        if expiry_dt.tzinfo is None:
            expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
        is_expired = now > expiry_dt

    scan_count = scan_ledger.get("scan_count", 0) + 1

    hours_since_last_scan = 24.0
    last_scanned = scan_ledger.get("last_scanned")
    if last_scanned:
        if last_scanned.tzinfo is None:
            last_scanned = last_scanned.replace(tzinfo=timezone.utc)
        hours_since_last_scan = max(0.0, (now - last_scanned).total_seconds() / 3600.0)

    distance_km = 0.0
    locations = scan_ledger.get("locations", [])
    if locations:
        last_loc = locations[-1]
        distance_km = calculate_haversine_distance(
            last_loc.get("lat", 0.0),
            last_loc.get("lng", 0.0),
            req.latitude,
            req.longitude,
        )

    location_names = [loc.get("name") for loc in locations if loc.get("name")]
    if req.location_name not in location_names:
        location_names.append(req.location_name)
    location_count = len(set(location_names))

    anomaly_result = AIService.detect_scan_anomaly(
        scan_count=scan_count,
        hours_since_last_scan=hours_since_last_scan,
        distance_km=distance_km,
        is_expired=is_expired,
        location_count=location_count,
    )

    loc_entry = {
        "name": req.location_name,
        "lat": req.latitude,
        "lng": req.longitude,
        "timestamp": now,
    }

    await db.scans.update_one(
        {"serial_number": req.serial_number},
        {
            "$set": {
                "scan_count": scan_count,
                "last_scanned": now,
                "is_anomaly": anomaly_result["is_anomaly"],
                "status": "Flagged Anomalous" if anomaly_result["is_anomaly"] else "Authentic",
            },
            "$push": {
                "locations": loc_entry,
                "timestamps": now,
            },
        },
    )

    if anomaly_result["is_anomaly"]:
        report_id = f"REP-{ObjectId()}"[:15].upper()
        await db.counterfeit_reports.insert_one(
            {
                "report_id": report_id,
                "serial_number": req.serial_number,
                "medicine_name": medicine["name"] if medicine else "Unknown",
                "batch_number": scan_ledger["batch_number"],
                "reporter_role": "AI Verification Engine",
                "location_name": req.location_name,
                "latitude": req.latitude,
                "longitude": req.longitude,
                "description": f"AI flagged anomaly: {anomaly_result['reason']}",
                "risk_level": "High" if scan_count < 10 else "Critical",
                "status": "Pending Investigation",
                "created_at": now,
            }
        )

        regulator_emails = [r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})]
        await NotificationService.send_security_alert(
            regulator_emails,
            subject="AI SECURITY EXCEPTION: Suspicious QR Verification Activity",
            body=(
                f"Batch {scan_ledger['batch_number']} of drug {medicine['name'] if medicine else 'N/A'} "
                f"triggered an anomaly exception alert. Scan Location: {req.location_name}. "
                f"Confidence Score: {anomaly_result['confidence']*100:.1f}%. Details: {anomaly_result['reason']}."
            ),
        )

        await realtime_manager.broadcast(
            "ANOMALY_DETECTED",
            {
                "report_id": report_id,
                "serial_number": req.serial_number,
                "batch_number": scan_ledger["batch_number"],
                "medicine_name": medicine["name"] if medicine else "Unknown",
                "location_name": req.location_name,
                "reason": anomaly_result["reason"],
                "scan_count": scan_count,
            },
            roles={UserRole.REGULATOR.value},
        )
    else:
        await realtime_manager.broadcast(
            "SCAN_VERIFIED",
            {
                "serial_number": req.serial_number,
                "batch_number": scan_ledger["batch_number"],
                "location_name": req.location_name,
                "scan_count": scan_count,
            },
            roles={UserRole.REGULATOR.value},
        )

    mfg_name = "Unknown Manufacturer"
    if medicine and ObjectId.is_valid(medicine.get("manufacturer_id", "")):
        mfg = await db.users.find_one({"_id": ObjectId(medicine["manufacturer_id"])})
        if mfg:
            mfg_name = mfg["full_name"]

    return {
        "serial_number": req.serial_number,
        "batch_number": scan_ledger["batch_number"],
        "is_anomaly": anomaly_result["is_anomaly"],
        "confidence_score": (
            round((1.0 - anomaly_result["confidence"]) * 100.0, 1)
            if anomaly_result["is_anomaly"]
            else round(anomaly_result["confidence"] * 100.0, 1)
        ),
        "reason": anomaly_result["reason"],
        "mode": anomaly_result.get("mode"),
        "medicine": {
            "name": medicine["name"] if medicine else "Unknown",
            "formulation": medicine["formulation"] if medicine else "Unknown",
            "strength": medicine["strength"] if medicine else "Unknown",
            "manufacturer_name": mfg_name,
            "expiry_date": batch["expiry_date"].isoformat() if batch else "Unknown",
        }
        if medicine
        else None,
    }


@router.post("/predict-risk")
async def predict_risk(
    req: PredictRiskRequest,
    user: dict = Depends(require_role([UserRole.REGULATOR, UserRole.MANUFACTURER])),
):
    return AIService.calculate_risk_score(
        supplier_rating=req.supplier_rating,
        price_discrepancy_percent=req.price_discrepancy_percent,
        transit_temp_anomaly=req.transit_temp_anomaly,
        failed_scans=req.failed_scans,
    )


@router.get("/anomalies")
async def list_ai_anomalies(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    cursor = db.scans.find({"is_anomaly": True}).sort("last_scanned", -1)
    anomalies = []
    async for a in cursor:
        a["_id"] = str(a["_id"])
        if a.get("last_scanned"):
            a["last_scanned"] = a["last_scanned"].isoformat()
        anomalies.append(a)
    return anomalies


@router.get("/reports")
async def list_counterfeit_reports(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    cursor = db.counterfeit_reports.find().sort("created_at", -1).limit(50)
    reports = []
    async for r in cursor:
        r["_id"] = str(r["_id"])
        if r.get("created_at"):
            r["created_at"] = r["created_at"].isoformat()
        reports.append(r)
    return reports


@router.put("/reports/{report_id}/status")
async def update_report_status(
    report_id: str,
    req: ReportStatusUpdate,
    user: dict = Depends(require_role([UserRole.REGULATOR])),
):
    allowed = {"Pending Investigation", "Under Review", "Confirmed Counterfeit", "False Alarm"}
    if req.status not in allowed:
        raise HTTPException(status_code=400, detail=f"Status must be one of {sorted(allowed)}")

    db = get_database()
    report = await db.counterfeit_reports.find_one({"report_id": report_id})
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")

    await db.counterfeit_reports.update_one({"report_id": report_id}, {"$set": {"status": req.status}})

    # Sync scan anomaly flag when regulator explicitly marks Confirmed Counterfeit or False Alarm
    if report.get("serial_number"):
        if req.status == "Confirmed Counterfeit":
            await db.scans.update_one(
                {"serial_number": report["serial_number"]},
                {"$set": {"is_anomaly": True, "status": "Confirmed Counterfeit"}},
            )
        elif req.status == "False Alarm":
            await db.scans.update_one(
                {"serial_number": report["serial_number"]},
                {"$set": {"is_anomaly": False, "status": "Authentic"}},
            )

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="REPORT_STATUS_UPDATED",
        details=f"Labeled report {report_id} as '{req.status}'",
        user_id=str(user["_id"]),
    )
    await realtime_manager.broadcast(
        "REPORT_STATUS_UPDATED",
        {"report_id": report_id, "status": req.status},
        roles={UserRole.REGULATOR.value},
    )
    return {"message": f"Report {report_id} updated to '{req.status}'."}


@router.get("/model-status")
async def get_model_status(user: dict = Depends(require_role([UserRole.REGULATOR, UserRole.MANUFACTURER]))):
    db = get_database()
    status_info = AIService.get_loaded_status()

    iso_meta = await db.model_metadata.find_one({"model_name": "isolation_forest"}, {"_id": 0})
    rf_meta = await db.model_metadata.find_one({"model_name": "random_forest"}, {"_id": 0})

    scan_count = await db.scans.count_documents({})
    batch_count = await db.batches.count_documents({})
    report_count = await db.counterfeit_reports.count_documents({})

    return {
        "loaded": status_info,
        "isolation_forest_metadata": iso_meta,
        "random_forest_metadata": rf_meta,
        "live_database_counts": {
            "scans": scan_count,
            "batches": batch_count,
            "counterfeit_reports": report_count,
        },
    }


@router.post("/train-from-db")
async def train_models_from_db(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    scan_df, risk_df = await AIService.build_real_datasets_from_mongo(db)

    results = {}
    errors = {}

    try:
        iso_metrics = AIService.train_isolation_forest_from_df(scan_df, data_source="mongodb_live")
        await db.model_metadata.update_one(
            {"model_name": "isolation_forest"}, {"$set": iso_metrics}, upsert=True
        )
        results["isolation_forest"] = iso_metrics
    except ValueError as ve:
        errors["isolation_forest"] = str(ve)

    try:
        rf_metrics = AIService.train_random_forest_from_df(risk_df, data_source="mongodb_live")
        await db.model_metadata.update_one(
            {"model_name": "random_forest"}, {"$set": rf_metrics}, upsert=True
        )
        results["random_forest"] = rf_metrics
    except ValueError as ve:
        errors["random_forest"] = str(ve)

    if not results:
        raise HTTPException(
            status_code=400,
            detail={"message": "Insufficient real MongoDB data to train models.", "errors": errors},
        )

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="AI_MODEL_RETRAINED",
        details=f"Retrained models on live MongoDB data: {list(results.keys())}",
        user_id=str(user["_id"]),
    )
    await realtime_manager.broadcast("MODEL_RETRAINED", {"source": "mongodb_live", "results": results})
    return {"message": "Model training completed using live database records.", "results": results, "warnings": errors}


@router.post("/train-csv")
async def train_model_from_csv(
    model_type: str = Form(...),  # "isolation_forest" or "random_forest"
    file: UploadFile = File(...),
    user: dict = Depends(require_role([UserRole.REGULATOR])),
):
    if model_type not in ("isolation_forest", "random_forest"):
        raise HTTPException(status_code=400, detail="model_type must be 'isolation_forest' or 'random_forest'.")

    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv dataset file.")

    try:
        raw = await file.read()
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to parse CSV file: {e}")

    db = get_database()
    try:
        if model_type == "isolation_forest":
            metrics = AIService.train_isolation_forest_from_df(df, data_source=f"csv:{file.filename}")
        else:
            metrics = AIService.train_random_forest_from_df(df, data_source=f"csv:{file.filename}")
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

    await db.model_metadata.update_one({"model_name": model_type}, {"$set": metrics}, upsert=True)
    await log_activity(
        username=user["username"],
        role=user["role"],
        action="AI_MODEL_RETRAINED",
        details=f"Trained {model_type} from real CSV dataset '{file.filename}' ({metrics['sample_count']} rows).",
        user_id=str(user["_id"]),
    )
    await realtime_manager.broadcast("MODEL_RETRAINED", {"source": file.filename, "results": {model_type: metrics}})
    return {"message": f"Successfully trained {model_type} on {metrics['sample_count']} real records.", "metrics": metrics}
