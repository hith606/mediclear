from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel
from bson import ObjectId

from app.core.database import get_database
from app.core.security import sign_serial, verify_serial_signature
from app.models.counterfeit_report import CounterfeitReportCreate
from app.services.ai_service import AIService, calculate_haversine_distance
from app.services.notification_service import NotificationService

router = APIRouter()

class FeedbackSubmit(BaseModel):
    serial_number: str
    rating: int  # 1 to 5
    comments: str


def _evaluate_scan_telemetry(
    scan_ledger: dict,
    is_expired: bool,
    location_name: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
) -> tuple[int, dict, Optional[dict]]:
    """Compute live scan telemetry, run Isolation Forest anomaly detection, and build location entry."""
    scan_count = scan_ledger.get("scan_count", 0) + 1
    now_utc = datetime.now(timezone.utc)

    hours_since_last_scan = 24.0
    last_scanned = scan_ledger.get("last_scanned")
    if last_scanned:
        if last_scanned.tzinfo is None:
            last_scanned = last_scanned.replace(tzinfo=timezone.utc)
        hours_since_last_scan = max(0.0, (now_utc - last_scanned).total_seconds() / 3600.0)

    distance_km = 0.0
    locations = scan_ledger.get("locations", [])
    if locations and latitude is not None and longitude is not None:
        last_loc = locations[-1]
        if last_loc.get("lat") is not None and last_loc.get("lng") is not None:
            distance_km = calculate_haversine_distance(
                float(last_loc["lat"]), float(last_loc["lng"]), latitude, longitude
            )

    loc_label = (location_name or "").strip() or (
        f"{latitude:.2f}, {longitude:.2f}" if latitude is not None and longitude is not None else "Public Portal"
    )
    distinct_names = {loc.get("name") for loc in locations if loc.get("name")}
    if loc_label != "Public Portal":
        distinct_names.add(loc_label)
    location_count = max(1, len(distinct_names))

    anomaly_result = AIService.detect_scan_anomaly(
        scan_count=scan_count,
        hours_since_last_scan=hours_since_last_scan,
        distance_km=distance_km,
        is_expired=is_expired,
        location_count=location_count,
    )

    loc_entry = None
    if location_name or (latitude is not None and longitude is not None):
        loc_entry = {
            "name": loc_label,
            "lat": latitude,
            "lng": longitude,
            "timestamp": now_utc,
        }

    return scan_count, anomaly_result, loc_entry


#review
# Instant medicine verification for consumers (Unauthenticated)
@router.get("/verify/{serial_number}")
async def public_verify_medicine(
    serial_number: str,
    sig: Optional[str] = Query(None, description="HMAC-SHA256 QR signature"),
    location_name: Optional[str] = Query(None),
    latitude: Optional[float] = Query(None),
    longitude: Optional[float] = Query(None),
    record_scan: bool = Query(True),
):
    db = get_database()
    
    # Look up serial number in ledger
    scan_ledger = await db.scans.find_one({"serial_number": serial_number})
    if not scan_ledger:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="QR Serial number not found in system. This product is highly likely counterfeit."
        )
        
    # Get batch details
    batch = await db.batches.find_one({"batch_number": scan_ledger["batch_number"]})
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Manufacturing batch record not found."
        )
         
    # Get medicine details
    medicine = await db.medicines.find_one({"sku": scan_ledger["sku"]})
    if not medicine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Medicine catalog profile not found."
        )
         
    # Get manufacturer details
    manufacturer_name = "Unknown Manufacturer"
    if ObjectId.is_valid(str(medicine.get("manufacturer_id", ""))):
        mfg_user = await db.users.find_one({"_id": ObjectId(medicine["manufacturer_id"])})
        if mfg_user:
            manufacturer_name = mfg_user["full_name"]

    # 1. Verify HMAC QR Signature (if supplied by QR scan)
    expected_sig = scan_ledger.get("qr_signature") or sign_serial(serial_number)
    if sig is not None and sig.strip() != "":
        sig_valid = verify_serial_signature(serial_number, sig, expected_signature=expected_sig)
        signature_status = "Verified (HMAC-SHA256)" if sig_valid else "Invalid / Forged"
    else:
        sig_valid = None
        signature_status = "Not Provided (Manual Lookup)"

    # 2. Check batch expiry & recall
    is_recalled = (batch["status"] == "Recalled")
    expiry_dt = batch["expiry_date"]
    if expiry_dt.tzinfo is None:
        expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
    is_expired = datetime.now(timezone.utc) > expiry_dt

    # 3. Run live AI scan-velocity check & record scan telemetry (unless QR signature is forged)
    scan_count = scan_ledger.get("scan_count", 0)
    is_anomaly = bool(scan_ledger.get("is_anomaly", False))
    ai_reason = "No anomalies detected."
    ai_confidence = 0.0

    if sig_valid is False:
        # Log forged signature attempt immediately
        report_id = f"REP-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{ObjectId()}"[:20].upper()
        await db.counterfeit_reports.insert_one({
            "report_id": report_id,
            "serial_number": serial_number,
            "medicine_name": medicine["name"],
            "batch_number": scan_ledger["batch_number"],
            "reporter_role": "Consumer",
            "location_name": location_name or "Public Portal",
            "latitude": latitude,
            "longitude": longitude,
            "description": "Forged or invalid HMAC QR signature detected during verification.",
            "risk_level": "Critical",
            "status": "Confirmed Counterfeit",
            "created_at": datetime.now(timezone.utc),
        })
    elif record_scan:
        scan_count, anomaly_result, loc_entry = _evaluate_scan_telemetry(
            scan_ledger, is_expired, location_name, latitude, longitude
        )
        was_already_anomaly = is_anomaly
        is_anomaly = bool(anomaly_result["is_anomaly"] or was_already_anomaly)
        ai_reason = anomaly_result["reason"]
        ai_confidence = anomaly_result["confidence"]

        now_utc = datetime.now(timezone.utc)
        update_ops = {
            "$set": {
                "scan_count": scan_count,
                "last_scanned": now_utc,
                "is_anomaly": is_anomaly,
                "status": "Flagged Anomalous" if is_anomaly else scan_ledger.get("status", "Authentic"),
            },
            "$push": {"timestamps": now_utc},
        }
        if loc_entry:
            update_ops["$push"]["locations"] = loc_entry

        await db.scans.update_one({"serial_number": serial_number}, update_ops)

        if anomaly_result["is_anomaly"] and not was_already_anomaly:
            report_id = f"REP-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{ObjectId()}"[:20].upper()
            await db.counterfeit_reports.insert_one({
                "report_id": report_id,
                "serial_number": serial_number,
                "medicine_name": medicine["name"],
                "batch_number": scan_ledger["batch_number"],
                "reporter_role": "Consumer",
                "location_name": location_name or "Public Portal",
                "latitude": latitude,
                "longitude": longitude,
                "description": f"AI flagged anomaly on consumer verification: {ai_reason}",
                "risk_level": "High" if scan_count < 10 else "Critical",
                "status": "Pending Investigation",
                "created_at": now_utc,
            })

    # 4. Calculate final safety evaluation
    safety_status = "Authentic"
    safety_message = "This medicine is verified as authentic and safe for consumption."

    if sig_valid is False:
        safety_status = "FORGED_SIGNATURE"
        safety_message = "CRITICAL: QR cryptographic signature is invalid. This QR label may be forged or tampered!"
    elif is_recalled:
        safety_status = "RECALLED"
        safety_message = "WARNING: This batch has been officially RECALLED by the Regulatory Authority. Do not consume."
    elif is_expired:
        safety_status = "EXPIRED"
        safety_message = f"WARNING: This medicine expired on {batch['expiry_date'].strftime('%Y-%m-%d')}. Do not consume."
    elif is_anomaly:
        safety_status = "Suspicious"
        safety_message = f"CAUTION: Possible cloned QR detected ({ai_reason}). Verify physical packaging before use."

    # 5. Structured 3-Check Breakdown
    digital_check = (
        {"status": "fail", "label": "Forged Signature", "detail": "QR cryptographic HMAC signature did not match server record."}
        if sig_valid is False
        else {"status": "pass", "label": "Cryptographic Signature Verified", "detail": "Serial registered and HMAC-SHA256 signature valid."}
        if sig_valid is True
        else {"status": "warn", "label": "Manual Serial Lookup", "detail": "Serial exists in registry; scan the QR sticker to verify cryptographic signature."}
    )

    batch_ai_check = (
        {"status": "fail", "label": "Batch Recalled", "detail": "Officially blacklisted by Regulatory Authority."}
        if is_recalled
        else {"status": "fail", "label": "Batch Expired", "detail": f"Expired on {batch['expiry_date'].strftime('%Y-%m-%d')}."}
        if is_expired
        else {"status": "warn" if is_anomaly else "pass", "label": "AI Anomaly Flagged" if is_anomaly else "Normal Scan Velocity", "detail": f"Total scans: {scan_count}. {ai_reason}"}
    )

    custody_owner = scan_ledger.get("current_owner_name") or manufacturer_name
    custody_role = scan_ledger.get("current_owner_role") or "Manufacturer"

    return {
        "serial_number": serial_number,
        "batch_number": scan_ledger["batch_number"],
        "safety_status": safety_status,
        "safety_message": safety_message,
        "is_recalled": is_recalled,
        "is_expired": is_expired,
        "is_anomaly": is_anomaly,
        "scan_count": scan_count,
        "signature_status": signature_status,
        "ai_anomaly_reason": ai_reason,
        "ai_confidence": ai_confidence,
        "checks": {
            "digital_identity": digital_check,
            "batch_and_ai": {
                **batch_ai_check,
                "scan_count": scan_count,
                "is_recalled": is_recalled,
                "is_expired": is_expired,
                "is_anomaly": is_anomaly,
            },
            "supply_chain": {
                "current_owner_name": custody_owner,
                "current_owner_role": custody_role,
                "custody_status": scan_ledger.get("status", "Authentic"),
            },
        },
        "medicine": {
            "name": medicine["name"],
            "generic_name": medicine["generic_name"],
            "sku": medicine["sku"],
            "formulation": medicine["formulation"],
            "strength": medicine["strength"],
            "description": medicine.get("description", ""),
            "manufacturer_name": manufacturer_name,
            "manufacture_date": batch["manufacture_date"].isoformat(),
            "expiry_date": batch["expiry_date"].isoformat(),
            "has_reference_image": bool(medicine.get("package_image_url")),
        }
    }

# Counterfeit Reporting (Unauthenticated)
@router.post("/report", status_code=status.HTTP_201_CREATED)
async def submit_counterfeit_report(report: CounterfeitReportCreate):
    db = get_database()
    
    report_dict = report.model_dump()
    report_id = f"REP-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{ObjectId()}"[:20].upper()
    
    report_dict["report_id"] = report_id
    report_dict["status"] = "Pending Investigation"
    report_dict["created_at"] = datetime.now(timezone.utc)
    
    await db.counterfeit_reports.insert_one(report_dict)
    
    # Notify Regulatory authorities immediately
    NotificationService.send_email(
        to_email="recalls-alerts@mediclear.gov",
        subject=f"ALERT: Counterfeit Medicine Reported - {report.serial_number}",
        body=(
            f"A suspicious product scan was reported by a consumer at {report.location_name}.\n\n"
            f"Details:\n"
            f"- Serial Number: {report.serial_number}\n"
            f"- Declared Batch: {report.batch_number or 'Unknown'}\n"
            f"- Description: {report.description}\n\n"
            f"Please review the Incident Management Board."
        )
    )
    
    return {
        "message": "Report submitted successfully. Regulatory agents have been notified.",
        "report_id": report_id
    }

# Submit feedback on verified medicines
@router.post("/feedback", status_code=status.HTTP_201_CREATED)
async def submit_feedback(fb: FeedbackSubmit):
    db = get_database()
    
    # Insert feedback
    await db.feedbacks.insert_one({
        "serial_number": fb.serial_number,
        "rating": fb.rating,
        "comments": fb.comments,
        "created_at": datetime.now(timezone.utc)
    })
    
    return {"message": "Feedback submitted successfully."}
