from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel

from app.core.database import get_database
from app.models.counterfeit_report import CounterfeitReportCreate
from app.models.user import UserRole
from app.services.ai_service import AIService, calculate_haversine_distance
from app.services.notification_service import NotificationService
from app.services.realtime_service import realtime_manager

router = APIRouter()


class FeedbackSubmit(BaseModel):
    serial_number: str
    rating: int
    comments: str


@router.get("/verify/{serial_number}")
async def public_verify_medicine(
    serial_number: str,
    record_scan: bool = Query(False),
    location_name: Optional[str] = Query(None),
    lat: Optional[float] = Query(None),
    lng: Optional[float] = Query(None),
):
    db = get_database()
    now = datetime.now(timezone.utc)

    scan_ledger = await db.scans.find_one({"serial_number": serial_number})
    if not scan_ledger:
        if record_scan:
            report_id = f"REP-{ObjectId()}"[:15].upper()
            loc_label = location_name or "Public Consumer Portal"
            await db.counterfeit_reports.insert_one(
                {
                    "report_id": report_id,
                    "serial_number": serial_number,
                    "medicine_name": "Unregistered Product",
                    "batch_number": "UNKNOWN",
                    "reporter_role": "Consumer",
                    "location_name": loc_label,
                    "latitude": lat,
                    "longitude": lng,
                    "description": "Consumer scanned an unregistered QR serial number.",
                    "risk_level": "Critical",
                    "status": "Confirmed Counterfeit",
                    "created_at": now,
                }
            )
            regulator_emails = [
                r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})
            ]
            await NotificationService.send_security_alert(
                regulator_emails,
                subject=f"CRITICAL ALERT: Unregistered QR Scanned ({serial_number})",
                body=f"An unregistered serial ({serial_number}) was scanned via Public Portal at {loc_label}.",
            )
            await realtime_manager.broadcast(
                "ANOMALY_DETECTED",
                {
                    "report_id": report_id,
                    "serial_number": serial_number,
                    "location_name": loc_label,
                    "risk_level": "Critical",
                    "reason": "Unregistered QR Serial scanned",
                },
                roles={UserRole.REGULATOR.value},
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QR Serial number not found in system. This product is highly likely counterfeit.",
        )

    batch = await db.batches.find_one({"batch_number": scan_ledger["batch_number"]})
    if not batch:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Manufacturing batch record not found.",
        )

    medicine = await db.medicines.find_one({"sku": scan_ledger["sku"]})
    if not medicine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medicine catalog profile not found.",
        )

    manufacturer_name = "Unknown Manufacturer"
    if ObjectId.is_valid(medicine.get("manufacturer_id", "")):
        mfg_user = await db.users.find_one({"_id": ObjectId(medicine["manufacturer_id"])})
        if mfg_user:
            manufacturer_name = mfg_user["full_name"]

    expiry_dt = batch["expiry_date"]
    if expiry_dt.tzinfo is None:
        expiry_dt = expiry_dt.replace(tzinfo=timezone.utc)
    is_expired = now > expiry_dt
    is_recalled = batch["status"] == "Recalled"

    ai_result = None
    if record_scan:
        scan_count = scan_ledger.get("scan_count", 0) + 1
        hours_since_last = 24.0
        last_scanned = scan_ledger.get("last_scanned")
        if last_scanned:
            if last_scanned.tzinfo is None:
                last_scanned = last_scanned.replace(tzinfo=timezone.utc)
            hours_since_last = max(0.0, (now - last_scanned).total_seconds() / 3600.0)

        locations = scan_ledger.get("locations", [])
        loc_label = location_name or "Consumer Verification Portal"
        distance_km = 0.0
        if locations and lat is not None and lng is not None:
            last_loc = locations[-1]
            if last_loc.get("lat") is not None and last_loc.get("lng") is not None:
                distance_km = calculate_haversine_distance(last_loc["lat"], last_loc["lng"], lat, lng)

        distinct_locs = {loc.get("name") for loc in locations if loc.get("name")}
        distinct_locs.add(loc_label)

        ai_result = AIService.detect_scan_anomaly(
            scan_count=scan_count,
            hours_since_last_scan=hours_since_last,
            distance_km=distance_km,
            is_expired=is_expired,
            location_count=len(distinct_locs),
        )

        is_anom = bool(scan_ledger.get("is_anomaly", False) or ai_result["is_anomaly"])
        update_doc = {
            "$set": {
                "scan_count": scan_count,
                "last_scanned": now,
                "is_anomaly": is_anom,
                "status": "Recalled" if is_recalled else ("Flagged Anomalous" if is_anom else "Authentic"),
            },
            "$push": {
                "timestamps": now,
                "locations": {
                    "name": loc_label,
                    "lat": lat if lat is not None else 0.0,
                    "lng": lng if lng is not None else 0.0,
                    "timestamp": now,
                },
            },
        }
        await db.scans.update_one({"serial_number": serial_number}, update_doc)
        scan_ledger["scan_count"] = scan_count
        scan_ledger["is_anomaly"] = is_anom

        if ai_result["is_anomaly"]:
            report_id = f"REP-{ObjectId()}"[:15].upper()
            await db.counterfeit_reports.insert_one(
                {
                    "report_id": report_id,
                    "serial_number": serial_number,
                    "medicine_name": medicine["name"],
                    "batch_number": scan_ledger["batch_number"],
                    "reporter_role": "Consumer AI Scan",
                    "location_name": loc_label,
                    "latitude": lat,
                    "longitude": lng,
                    "description": f"Real-time AI anomaly detected on consumer scan: {ai_result['reason']}",
                    "risk_level": "High" if scan_count < 10 else "Critical",
                    "status": "Pending Investigation",
                    "created_at": now,
                }
            )
            regulator_emails = [
                r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})
            ]
            await NotificationService.send_security_alert(
                regulator_emails,
                subject=f"AI ALERT: Suspicious Scan on {medicine['name']} ({serial_number})",
                body=f"Scan #{scan_count} at {loc_label} flagged: {ai_result['reason']}",
            )
            await realtime_manager.broadcast(
                "ANOMALY_DETECTED",
                {
                    "report_id": report_id,
                    "serial_number": serial_number,
                    "medicine_name": medicine["name"],
                    "location_name": loc_label,
                    "reason": ai_result["reason"],
                },
                roles={UserRole.REGULATOR.value},
            )
        else:
            await realtime_manager.broadcast(
                "SCAN_VERIFIED",
                {
                    "serial_number": serial_number,
                    "batch_number": scan_ledger["batch_number"],
                    "location_name": loc_label,
                    "scan_count": scan_count,
                },
                roles={UserRole.REGULATOR.value},
            )

    safety_status = "Authentic"
    safety_message = "This medicine is verified as authentic and safe for consumption."

    if is_recalled:
        safety_status = "RECALLED"
        safety_message = "WARNING: This batch has been officially RECALLED by the Regulatory Authority. Do not consume."
    elif scan_ledger.get("is_anomaly", False):
        safety_status = "Suspicious"
        safety_message = "CAUTION: This unit has been flagged as suspicious by our AI verification systems due to anomaly scans."

    if is_expired:
        safety_status = "EXPIRED"
        safety_message = f"WARNING: This medicine expired on {batch['expiry_date'].strftime('%Y-%m-%d')}. Do not consume."

    return {
        "serial_number": serial_number,
        "batch_number": scan_ledger["batch_number"],
        "scan_count": scan_ledger.get("scan_count", 0),
        "safety_status": safety_status,
        "safety_message": safety_message,
        "is_recalled": is_recalled,
        "is_expired": is_expired,
        "ai_verification": ai_result,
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
        },
    }


@router.post("/report", status_code=status.HTTP_201_CREATED)
async def submit_counterfeit_report(report: CounterfeitReportCreate):
    db = get_database()
    now = datetime.now(timezone.utc)

    report_dict = report.model_dump()
    report_id = f"REP-{now.strftime('%Y%m%d')}-{ObjectId()}"[:20].upper()

    # Auto-enrich medicine_name and batch_number from scan ledger if available
    if report.serial_number and (not report_dict.get("medicine_name") or not report_dict.get("batch_number")):
        scan = await db.scans.find_one({"serial_number": report.serial_number})
        if scan:
            report_dict["batch_number"] = report_dict.get("batch_number") or scan.get("batch_number")
            med = await db.medicines.find_one({"sku": scan.get("sku")})
            if med:
                report_dict["medicine_name"] = report_dict.get("medicine_name") or med.get("name")

    report_dict["report_id"] = report_id
    report_dict["status"] = "Pending Investigation"
    report_dict["created_at"] = now

    await db.counterfeit_reports.insert_one(report_dict)

    regulator_emails = [r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})]
    await NotificationService.send_security_alert(
        regulator_emails,
        subject=f"ALERT: Counterfeit Medicine Reported - {report.serial_number}",
        body=(
            f"A suspicious product scan was reported at {report.location_name}.\n\n"
            f"Details:\n"
            f"- Serial Number: {report.serial_number}\n"
            f"- Declared Batch: {report_dict.get('batch_number') or 'Unknown'}\n"
            f"- Description: {report.description}\n\n"
            f"Please review the Incident Management Board."
        ),
    )

    await realtime_manager.broadcast(
        "COUNTERFEIT_REPORTED",
        {
            "report_id": report_id,
            "serial_number": report.serial_number,
            "medicine_name": report_dict.get("medicine_name") or "Unknown",
            "location_name": report.location_name,
            "risk_level": report.risk_level,
        },
        roles={UserRole.REGULATOR.value},
    )

    return {
        "message": "Report submitted successfully. Regulatory agents have been notified.",
        "report_id": report_id,
    }


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
async def submit_feedback(fb: FeedbackSubmit):
    db = get_database()
    await db.feedbacks.insert_one(
        {
            "serial_number": fb.serial_number,
            "rating": fb.rating,
            "comments": fb.comments,
            "created_at": datetime.now(timezone.utc),
        }
    )
    return {"message": "Feedback submitted successfully."}
