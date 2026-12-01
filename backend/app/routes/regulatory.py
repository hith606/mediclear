from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response

from app.core.database import get_database
from app.models.user import UserRole
from app.routes.auth import log_activity, require_role
from app.services.notification_service import NotificationService
from app.services.pdf_service import PDFService
from app.services.realtime_service import realtime_manager

router = APIRouter()


@router.get("/dashboard-stats")
async def get_dashboard_stats(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()

    total_users = await db.users.count_documents({})
    total_batches = await db.batches.count_documents({})
    active_recalls = await db.batches.count_documents({"status": "Recalled"})
    total_reports = await db.counterfeit_reports.count_documents({})

    total_scans = await db.scans.count_documents({})
    anomalous_scans = await db.scans.count_documents({"is_anomaly": True})
    anomaly_rate = (anomalous_scans / total_scans * 100.0) if total_scans > 0 else 0.0

    return {
        "total_users": total_users,
        "total_batches": total_batches,
        "active_recalls": active_recalls,
        "total_reports": total_reports,
        "total_scans": total_scans,
        "anomalous_scans": anomalous_scans,
        "anomaly_rate": round(anomaly_rate, 2),
    }


@router.get("/high-risk-suppliers")
async def get_high_risk_suppliers(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()

    # Aggregate all manufacturers with batches, recalls, and scan anomalies
    manufacturers = {}
    async for b in db.batches.find():
        mid = b.get("manufacturer_id", "unknown")
        entry = manufacturers.setdefault(
            mid,
            {"total_batches": 0, "recall_count": 0, "batch_numbers": []},
        )
        entry["total_batches"] += 1
        entry["batch_numbers"].append(b["batch_number"])
        if b.get("status") == "Recalled":
            entry["recall_count"] += 1

    high_risk: List[Dict[str, Any]] = []
    for mfg_id, info in manufacturers.items():
        mfg = await db.users.find_one({"_id": ObjectId(mfg_id)}) if ObjectId.is_valid(mfg_id) else None
        total_mfg_batches = info["total_batches"]
        recall_count = info["recall_count"]
        recall_rate = (recall_count / total_mfg_batches * 100.0) if total_mfg_batches > 0 else 0.0

        anomaly_count = await db.scans.count_documents(
            {"batch_number": {"$in": info["batch_numbers"]}, "is_anomaly": True}
        )
        confirmed_reports = await db.counterfeit_reports.count_documents(
            {"batch_number": {"$in": info["batch_numbers"]}, "status": "Confirmed Counterfeit"}
        )

        # Include suppliers with recalls, anomalies, or confirmed counterfeit reports
        if recall_count == 0 and anomaly_count == 0 and confirmed_reports == 0:
            continue

        risk_status = "Low Risk"
        if recall_rate > 20 or recall_count >= 2 or confirmed_reports >= 2:
            risk_status = "High Risk"
        elif recall_count >= 1 or anomaly_count >= 1 or confirmed_reports >= 1:
            risk_status = "Medium Risk"

        high_risk.append(
            {
                "manufacturer_id": mfg_id,
                "manufacturer_name": mfg["full_name"] if mfg else "Unknown Manufacturer",
                "organization": mfg.get("organization", "N/A") if mfg else "N/A",
                "email": mfg["email"] if mfg else "N/A",
                "recall_count": recall_count,
                "anomaly_count": anomaly_count,
                "confirmed_reports": confirmed_reports,
                "total_batches": total_mfg_batches,
                "recall_rate": round(recall_rate, 1),
                "risk_status": risk_status,
            }
        )

    high_risk.sort(key=lambda x: (x["recall_count"], x["confirmed_reports"], x["anomaly_count"]), reverse=True)
    return high_risk


@router.post("/recall/{batch_number}")
async def issue_batch_recall(
    batch_number: str,
    user: dict = Depends(require_role([UserRole.REGULATOR])),
):
    db = get_database()

    batch = await db.batches.find_one({"batch_number": batch_number})
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")

    if batch["status"] == "Recalled":
        return {"message": f"Batch {batch_number} has already been recalled."}

    await db.batches.update_one({"batch_number": batch_number}, {"$set": {"status": "Recalled"}})
    await db.shipments.update_many({"batch_number": batch_number}, {"$set": {"status": "Recalled"}})
    await db.scans.update_many({"batch_number": batch_number}, {"$set": {"status": "Recalled"}})

    medicine = await db.medicines.find_one({"sku": batch["medicine_sku"]})
    medicine_name = medicine["name"] if medicine else "Unknown Medicine"

    stakeholder_ids = set()
    if batch.get("manufacturer_id"):
        stakeholder_ids.add(batch["manufacturer_id"])
    async for s in db.shipments.find({"batch_number": batch_number}):
        stakeholder_ids.add(s["sender_id"])
        stakeholder_ids.add(s["receiver_id"])

    stakeholders = []
    for s_id in stakeholder_ids:
        if ObjectId.is_valid(s_id):
            stakeholder = await db.users.find_one({"_id": ObjectId(s_id)})
            if stakeholder:
                stakeholders.append(
                    {"email": stakeholder["email"], "phone_number": stakeholder.get("phone_number")}
                )

    NotificationService.notify_recall(
        batch_number=batch_number,
        stakeholders=stakeholders,
        medicine_name=medicine_name,
    )

    await realtime_manager.broadcast(
        "BATCH_RECALLED",
        {
            "batch_number": batch_number,
            "medicine_name": medicine_name,
            "notified_nodes_count": len(stakeholders),
        },
    )

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="BATCH_RECALL",
        details=f"Issued automated recall for batch {batch_number} of {medicine_name}. Alerts dispatched.",
        user_id=str(user["_id"]),
    )

    return {
        "message": f"Recall issued successfully. Alerts dispatched to {len(stakeholders)} supply chain nodes.",
        "notified_nodes_count": len(stakeholders),
    }


@router.get("/export-pdf")
async def export_regulatory_pdf(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()

    total_users = await db.users.count_documents({})
    total_batches = await db.batches.count_documents({})
    active_recalls = await db.batches.count_documents({"status": "Recalled"})
    total_reports = await db.counterfeit_reports.count_documents({})
    total_scans = await db.scans.count_documents({})
    anomalous_scans = await db.scans.count_documents({"is_anomaly": True})
    anomaly_rate = (anomalous_scans / total_scans * 100.0) if total_scans > 0 else 0.0

    stats = {
        "total_users": total_users,
        "total_batches": total_batches,
        "active_recalls": active_recalls,
        "total_reports": total_reports,
        "anomaly_rate": anomaly_rate,
    }

    reports = []
    async for r in db.counterfeit_reports.find().sort("created_at", -1).limit(10):
        r["created_at"] = r["created_at"].isoformat()
        reports.append(r)

    recalls = []
    async for rc in db.batches.find({"status": "Recalled"}).sort("created_at", -1).limit(10):
        rc["created_at"] = rc["created_at"].isoformat()
        rc["manufacture_date"] = rc["manufacture_date"].isoformat()
        rc["expiry_date"] = rc["expiry_date"].isoformat()
        recalls.append(rc)

    pdf_bytes = PDFService.generate_regulatory_report(stats, reports, recalls)

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="REGULATORY_PDF_EXPORT",
        details="Exported audit reports as PDF document.",
        user_id=str(user["_id"]),
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": "attachment; filename=pharmaceutical_supply_chain_report.pdf"},
    )


@router.get("/counterfeit-map")
async def get_counterfeit_map(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    map_points = []
    async for report in db.counterfeit_reports.find().sort("created_at", -1):
        map_points.append(
            {
                "report_id": report["report_id"],
                "serial_number": report["serial_number"],
                "medicine_name": report.get("medicine_name", "Unknown"),
                "risk_level": report["risk_level"],
                "location_name": report["location_name"],
                "latitude": report.get("latitude"),
                "longitude": report.get("longitude"),
                "status": report["status"],
                "created_at": report["created_at"].isoformat(),
            }
        )
    return map_points


@router.get("/monthly-statistics")
async def get_monthly_statistics(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()

    total_scans = await db.scans.count_documents({})
    anomalous_scans = await db.scans.count_documents({"is_anomaly": True})
    authentic_scans = total_scans - anomalous_scans

    scan_statistics = [
        {"name": "Authentic Scans", "value": authentic_scans},
        {"name": "Anomalous Scans", "value": anomalous_scans},
    ]

    # Real 6-month trend aggregated from actual scan timestamps and counterfeit_reports in MongoDB
    now = datetime.now(timezone.utc)
    month_buckets: Dict[str, Dict[str, Any]] = {}
    ordered_keys: List[str] = []
    for offset in range(5, -1, -1):
        # Compute month start safely
        year = now.year
        month = now.month - offset
        while month <= 0:
            month += 12
            year -= 1
        dt = datetime(year, month, 1, tzinfo=timezone.utc)
        key = dt.strftime("%Y-%m")
        ordered_keys.append(key)
        month_buckets[key] = {"month": dt.strftime("%b %Y"), "authentic": 0, "suspicious": 0}

    async for scan in db.scans.find({}, {"timestamps": 1, "is_anomaly": 1}):
        is_anom = bool(scan.get("is_anomaly", False))
        timestamps = scan.get("timestamps") or []
        for idx, ts in enumerate(timestamps):
            if isinstance(ts, datetime):
                key = ts.strftime("%Y-%m")
                if key in month_buckets:
                    if is_anom and idx == len(timestamps) - 1:
                        month_buckets[key]["suspicious"] += 1
                    else:
                        month_buckets[key]["authentic"] += 1

    async for rep in db.counterfeit_reports.find({}, {"created_at": 1}):
        ts = rep.get("created_at")
        if isinstance(ts, datetime):
            key = ts.strftime("%Y-%m")
            if key in month_buckets:
                month_buckets[key]["suspicious"] += 1

    monthly_trend = [month_buckets[k] for k in ordered_keys]

    # Real aggregation for top reported medicines (no hardcoded fallback)
    pipeline = [
        {"$match": {"medicine_name": {"$ne": None}}},
        {"$group": {"_id": "$medicine_name", "count": {"$sum": 1}}},
        {"$sort": {"count": -1}},
        {"$limit": 5},
    ]
    top_reported_drugs = []
    async for item in db.counterfeit_reports.aggregate(pipeline):
        if item["_id"]:
            top_reported_drugs.append({"drug_name": item["_id"], "incidents": item["count"]})

    return {
        "scan_ratio": scan_statistics,
        "monthly_trend": monthly_trend,
        "top_reported_drugs": top_reported_drugs,
    }
