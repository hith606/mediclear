import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock, AsyncMock

# Mock out motor and database connections before importing main to avoid real DB execution
import sys
from types import ModuleType

mock_db_module = ModuleType("app.core.database")
sys.modules["app.core.database"] = mock_db_module

# Configure mock functions on database module
mock_db = MagicMock()
mock_db_module.get_database = lambda: mock_db
mock_db_module.connect_to_mongo = AsyncMock()
mock_db_module.close_mongo_connection = AsyncMock()

# Now import app.main
from app.main import app

client = TestClient(app)

def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "online"

def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    head_res = client.head("/health")
    assert head_res.status_code == 200

def test_user_registration_validation():
    # Attempt registration with incomplete schema (missing password)
    invalid_payload = {
        "username": "tester",
        "email": "tester@test.com",
        "role": "Consumer",
        "full_name": "Test User"
    }
    response = client.post("/api/v1/auth/register", json=invalid_payload)
    assert response.status_code == 422  # Validation error

def test_public_verify_nonexistent_serial():
    # Mock database to return None for scans
    mock_db.scans.find_one = AsyncMock(return_value=None)
    
    response = client.get("/api/v1/consumer/verify/MC-MOCK-INVALID-001")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()

from datetime import datetime, timedelta, timezone
from app.core.security import sign_serial, verify_serial_signature
from app.services.opencv_service import OpenCVService

def test_predict_risk_rbac():
    # Access restricted path without auth
    response = client.post("/api/v1/ai/predict-risk", json={
        "supplier_rating": 85,
        "price_discrepancy_percent": 2,
        "transit_temp_anomaly": False,
        "failed_scans": 0
    })
    assert response.status_code == 401  # Unauthorized (no token)


def test_qr_hmac_signing_and_forged_rejection():
    serial = "MC-SKU-ASP-500-B-ASP-001-0001"
    valid_sig = sign_serial(serial)
    assert verify_serial_signature(serial, valid_sig) is True
    assert verify_serial_signature(serial, "forgedsignature0") is False

    # Mock DB records for consumer verify with forged signature
    mock_db.scans.find_one = AsyncMock(return_value={
        "serial_number": serial,
        "qr_signature": valid_sig,
        "batch_number": "B-ASP-001",
        "sku": "SKU-ASP-500",
        "scan_count": 0,
        "locations": [],
        "is_anomaly": False,
        "status": "Authentic",
    })
    mock_db.batches.find_one = AsyncMock(return_value={
        "batch_number": "B-ASP-001",
        "medicine_sku": "SKU-ASP-500",
        "status": "Active",
        "manufacture_date": datetime.now(timezone.utc) - timedelta(days=10),
        "expiry_date": datetime.now(timezone.utc) + timedelta(days=365),
    })
    mock_db.medicines.find_one = AsyncMock(return_value={
        "name": "Aspirin 500mg",
        "generic_name": "Acetylsalicylic Acid",
        "sku": "SKU-ASP-500",
        "formulation": "Tablet",
        "strength": "500mg",
        "manufacturer_id": "non_object_id",
    })
    mock_db.counterfeit_reports.insert_one = AsyncMock()

    res = client.get(f"/api/v1/consumer/verify/{serial}?sig=forgedsignature0")
    assert res.status_code == 200
    body = res.json()
    assert body["safety_status"] == "FORGED_SIGNATURE"
    assert body["checks"]["digital_identity"]["status"] == "fail"


def test_consumer_verify_valid_sig_and_ai_telemetry():
    serial = "MC-SKU-ASP-500-B-ASP-001-0002"
    valid_sig = sign_serial(serial)

    mock_db.scans.find_one = AsyncMock(return_value={
        "serial_number": serial,
        "qr_signature": valid_sig,
        "batch_number": "B-ASP-001",
        "sku": "SKU-ASP-500",
        "scan_count": 0,
        "locations": [],
        "is_anomaly": False,
        "status": "Authentic",
    })
    mock_db.scans.update_one = AsyncMock()
    mock_db.batches.find_one = AsyncMock(return_value={
        "batch_number": "B-ASP-001",
        "medicine_sku": "SKU-ASP-500",
        "status": "Active",
        "manufacture_date": datetime.now(timezone.utc) - timedelta(days=10),
        "expiry_date": datetime.now(timezone.utc) + timedelta(days=365),
    })
    mock_db.medicines.find_one = AsyncMock(return_value={
        "name": "Aspirin 500mg",
        "generic_name": "Acetylsalicylic Acid",
        "sku": "SKU-ASP-500",
        "formulation": "Tablet",
        "strength": "500mg",
        "manufacturer_id": "non_object_id",
    })

    res = client.get(f"/api/v1/consumer/verify/{serial}?sig={valid_sig}")
    assert res.status_code == 200
    body = res.json()
    assert body["safety_status"] == "Authentic"
    assert body["scan_count"] == 1
    assert body["checks"]["digital_identity"]["status"] == "pass"
    mock_db.scans.update_one.assert_awaited_once()


def test_opencv_does_not_fabricate_fake_ocr_batch():
    import io
    from PIL import Image

    img = Image.new("RGB", (200, 120), color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    res = OpenCVService.process_and_compare(
        uploaded_image_bytes=buf.getvalue(),
        medicine_profile={
            "sku": "SKU-TEST-1",
            "name": "Test Drug",
            "generic_name": "Test Salt",
            "strength": "100mg",
            "formulation": "Tablet",
            "active_ingredients": ["Test Salt"],
        },
    )
    assert "8812" not in res["extracted_label_data"]["raw_text"]
    assert res["ocr_status"] in {"unavailable", "mismatch", "unreadable"}


def test_regulatory_monthly_statistics_uses_real_db_data():
    from app.core.security import create_access_token

    class AsyncCursorMock:
        def __init__(self, items):
            self._items = iter(items)

        def __aiter__(self):
            return self

        async def __anext__(self):
            try:
                return next(self._items)
            except StopIteration:
                raise StopAsyncIteration

    now_utc = datetime.now(timezone.utc)
    mock_db.users.find_one = AsyncMock(return_value={
        "_id": "reg1",
        "username": "regulator",
        "role": "Regulatory Authority",
        "status": "Approved",
    })
    mock_db.scans.find = MagicMock(return_value=AsyncCursorMock([
        {"scan_count": 2, "is_anomaly": False, "timestamps": [now_utc, now_utc]},
        {"scan_count": 6, "is_anomaly": True, "timestamps": [now_utc]},
    ]))
    mock_db.counterfeit_reports.find = MagicMock(return_value=AsyncCursorMock([
        {"created_at": now_utc, "medicine_name": "Aspirin 500mg"},
    ]))

    token = create_access_token("regulator", "Regulatory Authority")
    res = client.get(
        "/api/v1/regulatory/monthly-statistics",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["scan_ratio"] == [
        {"name": "Authentic Scans", "value": 2},
        {"name": "Anomalous Scans", "value": 2},
    ]
    assert len(data["monthly_trend"]) == 6
    current_bucket = data["monthly_trend"][-1]
    assert current_bucket["authentic"] == 2
    assert current_bucket["suspicious"] == 2
    assert data["top_reported_drugs"] == [{"drug_name": "Aspirin 500mg", "incidents": 1}]


def test_shipment_origin_and_destination_timeline():
    from bson import ObjectId
    from app.core.security import create_access_token

    class AsyncCursorMock:
        def __init__(self, items):
            self._items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        def __aiter__(self):
            self._iter = iter(self._items)
            return self

        async def __anext__(self):
            try:
                return next(self._iter)
            except StopIteration:
                raise StopAsyncIteration

    mfg_id = ObjectId()
    dist_id = ObjectId()
    serial = "MC-SKU-ASP-500-B-ASP-001-0001"
    stored_shipments = []

    async def users_find_one(query):
        if query.get("username") == "mfg1":
            return {
                "_id": mfg_id,
                "username": "mfg1",
                "full_name": "PharmaCorp Mfg",
                "role": "Manufacturer",
                "status": "Approved",
            }
        if query.get("_id") == dist_id:
            return {
                "_id": dist_id,
                "username": "dist1",
                "full_name": "Apex Distributors",
                "role": "Distributor",
                "status": "Approved",
            }
        if query.get("_id") == mfg_id:
            return {"_id": mfg_id, "full_name": "PharmaCorp Mfg"}
        return None

    async def insert_shipment(doc):
        saved = dict(doc)
        saved["_id"] = ObjectId()
        stored_shipments.append(saved)
        res = MagicMock()
        res.inserted_id = saved["_id"]
        return res

    mock_db.users.find_one = AsyncMock(side_effect=users_find_one)
    mock_db.batches.find_one = AsyncMock(return_value={
        "batch_number": "B-ASP-001",
        "medicine_sku": "SKU-ASP-500",
        "serial_numbers": [serial],
    })
    mock_db.scans.find_one = AsyncMock(return_value={
        "serial_number": serial,
        "batch_number": "B-ASP-001",
        "sku": "SKU-ASP-500",
        "status": "Manufactured",
        "current_owner_id": str(mfg_id),
        "scan_count": 0,
        "is_anomaly": False,
    })
    mock_db.medicines.find_one = AsyncMock(return_value={
        "sku": "SKU-ASP-500",
        "name": "Aspirin 500mg",
        "formulation": "Tablet",
        "strength": "500mg",
        "manufacturer_id": str(mfg_id),
    })
    mock_db.shipments.insert_one = AsyncMock(side_effect=insert_shipment)
    mock_db.scans.update_one = AsyncMock()
    mock_db.activity_logs.insert_one = AsyncMock()
    mock_db.shipments.find = MagicMock(side_effect=lambda *_a, **_kw: AsyncCursorMock(stored_shipments))

    token = create_access_token("mfg1", "Manufacturer")
    create_res = client.post(
        "/api/v1/tracking/shipments",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "batch_number": "B-ASP-001",
            "receiver_id": str(dist_id),
            "serial_numbers": [serial],
            "location": "Mumbai Hub",
            "coordinates": {"lat": 19.076, "lng": 72.8777},
            "destination_location": "Delhi Depot",
            "destination_coordinates": {"lat": 28.7041, "lng": 77.1025},
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["origin_location"] == "Mumbai Hub"
    assert created["origin_coordinates"] == {"lat": 19.076, "lng": 72.8777}
    assert created["destination_location"] == "Delhi Depot"
    assert created["destination_coordinates"] == {"lat": 28.7041, "lng": 77.1025}

    tl_res = client.get(f"/api/v1/tracking/verify/{serial}/timeline")
    assert tl_res.status_code == 200
    tl = tl_res.json()
    assert tl["destination_location"] == "Delhi Depot"
    assert tl["destination_coordinates"] == {"lat": 28.7041, "lng": 77.1025}
    assert len(tl["timeline"]) == 1
    assert tl["timeline"][0]["location"] == "Mumbai Hub"


def test_distributor_only_live_gps_and_pharmacy_signature_proof():
    from bson import ObjectId
    from app.core.security import create_access_token

    class AsyncCursorMock:
        def __init__(self, items):
            self._items = list(items)

        def sort(self, *_args, **_kwargs):
            return self

        def __aiter__(self):
            self._iter = iter(self._items)
            return self

        async def __anext__(self):
            try:
                return next(self._iter)
            except StopIteration:
                raise StopAsyncIteration

    mfg_id = ObjectId()
    dist_id = ObjectId()
    pharm_id = ObjectId()
    serial = "MC-SKU-ASP-500-B-ASP-001-0001"
    now_utc = datetime.now(timezone.utc)

    shipment_doc = {
        "_id": ObjectId(),
        "shipment_id": "SH-TEST-PROOF-01",
        "batch_number": "B-ASP-001",
        "medicine_sku": "SKU-ASP-500",
        "sender_id": str(dist_id),
        "receiver_id": str(pharm_id),
        "status": "In Transit",
        "serial_numbers": [serial],
        "origin_location": "Distributor Hub",
        "timeline": [],
        "created_at": now_utc,
        "updated_at": now_utc,
    }

    async def users_find_one(query):
        uname = query.get("username")
        if uname == "mfg1":
            return {"_id": mfg_id, "username": "mfg1", "full_name": "PharmaCorp", "role": "Manufacturer", "status": "Approved"}
        if uname == "dist1":
            return {"_id": dist_id, "username": "dist1", "full_name": "LogisticsLink", "role": "Distributor", "status": "Approved"}
        if uname == "pharm1":
            return {"_id": pharm_id, "username": "pharm1", "full_name": "WellnessMeds", "role": "Pharmacy", "status": "Approved"}
        return None

    async def update_shipment(_query, update_ops):
        if "$push" in update_ops and "timeline" in update_ops["$push"]:
            shipment_doc["timeline"].append(update_ops["$push"]["timeline"])
        if "$set" in update_ops:
            shipment_doc.update(update_ops["$set"])

    mock_db.users.find_one = AsyncMock(side_effect=users_find_one)
    mock_db.shipments.find_one = AsyncMock(side_effect=lambda *_a, **_kw: shipment_doc)
    mock_db.shipments.update_one = AsyncMock(side_effect=update_shipment)
    mock_db.scans.update_one = AsyncMock()
    mock_db.activity_logs.insert_one = AsyncMock()
    mock_db.batches.find = MagicMock(side_effect=lambda *_a, **_kw: AsyncCursorMock([{"batch_number": "B-ASP-001"}]))
    mock_db.shipments.find = MagicMock(side_effect=lambda *_a, **_kw: AsyncCursorMock([shipment_doc]))

    mfg_token = create_access_token("mfg1", "Manufacturer")
    dist_token = create_access_token("dist1", "Distributor")
    pharm_token = create_access_token("pharm1", "Pharmacy")

    # 1. Manufacturer cannot push live GPS/transit updates
    mfg_gps_res = client.put(
        "/api/v1/tracking/shipments/SH-TEST-PROOF-01/location",
        headers={"Authorization": f"Bearer {mfg_token}"},
        json={"location": "Pune", "coordinates": {"lat": 18.5204, "lng": 73.8567}},
    )
    assert mfg_gps_res.status_code == 403

    # 2. Distributor can push live GPS/transit updates
    dist_gps_res = client.put(
        "/api/v1/tracking/shipments/SH-TEST-PROOF-01/location",
        headers={"Authorization": f"Bearer {dist_token}"},
        json={"location": "Pune Bypass (Live GPS)", "coordinates": {"lat": 18.5204, "lng": 73.8567}},
    )
    assert dist_gps_res.status_code == 200

    # 3. Pharmacy cannot accept without signature
    no_sig_res = client.put(
        "/api/v1/tracking/shipments/SH-TEST-PROOF-01/receive",
        headers={"Authorization": f"Bearer {pharm_token}"},
        json={"location": "WellnessMeds Counter", "coordinates": {"lat": 12.9716, "lng": 77.5946}},
    )
    assert no_sig_res.status_code == 400

    # 4. Pharmacy signs and accepts -> Manufacturer sees signature proof on list_shipments
    fake_sig = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    sig_res = client.put(
        "/api/v1/tracking/shipments/SH-TEST-PROOF-01/receive",
        headers={"Authorization": f"Bearer {pharm_token}"},
        json={
            "location": "WellnessMeds Counter",
            "coordinates": {"lat": 12.9716, "lng": 77.5946},
            "signature_data": fake_sig,
            "signed_by": "Dr. Anita Rao",
        },
    )
    assert sig_res.status_code == 200
    assert sig_res.json()["delivery_signature"] == fake_sig
    assert sig_res.json()["signed_by"] == "Dr. Anita Rao"

    mfg_list = client.get(
        "/api/v1/tracking/shipments",
        headers={"Authorization": f"Bearer {mfg_token}"},
    )
    assert mfg_list.status_code == 200
    assert mfg_list.json()[0]["delivery_signature"] == fake_sig


