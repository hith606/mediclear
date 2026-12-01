import sys
from types import ModuleType
from unittest.mock import AsyncMock, MagicMock

import pandas as pd
from fastapi.testclient import TestClient

# Mock database module before importing app.main to isolate unit tests from a running Mongo instance
mock_db_module = ModuleType("app.core.database")
sys.modules["app.core.database"] = mock_db_module

mock_db = MagicMock()
mock_db_module.get_database = lambda: mock_db
mock_db_module.connect_to_mongo = AsyncMock()
mock_db_module.close_mongo_connection = AsyncMock()

from app.main import app  # noqa: E402
from app.services.ai_service import AIService  # noqa: E402

client = TestClient(app)


def test_read_root():
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["status"] == "online"


def test_notification_config_endpoint():
    response = client.get("/api/v1/auth/notification-config")
    assert response.status_code == 200
    data = response.json()
    assert "smtp_configured" in data
    assert "require_login_otp" in data


def test_user_registration_validation():
    invalid_payload = {
        "username": "tester",
        "email": "tester@test.com",
        "role": "Consumer",
        "full_name": "Test User",
    }
    response = client.post("/api/v1/auth/register", json=invalid_payload)
    assert response.status_code == 422


def test_public_verify_nonexistent_serial():
    mock_db.scans.find_one = AsyncMock(return_value=None)
    response = client.get("/api/v1/consumer/verify/MC-MOCK-INVALID-001")
    assert response.status_code == 404
    assert "not found" in response.json()["detail"].lower()


def test_predict_risk_rbac():
    response = client.post(
        "/api/v1/ai/predict-risk",
        json={
            "supplier_rating": 85,
            "price_discrepancy_percent": 2,
            "transit_temp_anomaly": False,
            "failed_scans": 0,
        },
    )
    assert response.status_code == 401


def test_forgot_password_unknown_user():
    mock_db.users.find_one = AsyncMock(return_value=None)
    response = client.post("/api/v1/auth/forgot-password", json={"username_or_email": "unknown@example.com"})
    assert response.status_code == 404


def test_real_data_model_training_pipeline():
    scan_df = pd.DataFrame(
        [
            {"scan_count": 1, "hours_since_last_scan": 24.0, "distance_km": 0.0, "is_expired": 0, "location_count": 1, "is_anomaly": 0},
            {"scan_count": 2, "hours_since_last_scan": 12.0, "distance_km": 15.0, "is_expired": 0, "location_count": 1, "is_anomaly": 0},
            {"scan_count": 1, "hours_since_last_scan": 48.0, "distance_km": 5.0, "is_expired": 0, "location_count": 1, "is_anomaly": 0},
            {"scan_count": 2, "hours_since_last_scan": 18.0, "distance_km": 30.0, "is_expired": 0, "location_count": 2, "is_anomaly": 0},
            {"scan_count": 11, "hours_since_last_scan": 0.05, "distance_km": 1400.0, "is_expired": 1, "location_count": 5, "is_anomaly": 1},
            {"scan_count": 9, "hours_since_last_scan": 0.1, "distance_km": 900.0, "is_expired": 0, "location_count": 4, "is_anomaly": 1},
        ]
    )
    iso_metrics = AIService.train_isolation_forest_from_df(scan_df, data_source="unit_test_csv")
    assert iso_metrics["sample_count"] == 6
    assert "f1_score" in iso_metrics

    risk_df = pd.DataFrame(
        [
            {"supplier_rating": 96, "price_discrepancy_percent": 2, "temp_anomaly": 0, "failed_scans": 0, "label": 0},
            {"supplier_rating": 92, "price_discrepancy_percent": 4, "temp_anomaly": 0, "failed_scans": 0, "label": 0},
            {"supplier_rating": 88, "price_discrepancy_percent": 5, "temp_anomaly": 0, "failed_scans": 1, "label": 0},
            {"supplier_rating": 90, "price_discrepancy_percent": 3, "temp_anomaly": 0, "failed_scans": 0, "label": 0},
            {"supplier_rating": 55, "price_discrepancy_percent": 30, "temp_anomaly": 1, "failed_scans": 4, "label": 1},
            {"supplier_rating": 45, "price_discrepancy_percent": 25, "temp_anomaly": 1, "failed_scans": 3, "label": 1},
            {"supplier_rating": 60, "price_discrepancy_percent": 28, "temp_anomaly": 1, "failed_scans": 5, "label": 1},
            {"supplier_rating": 50, "price_discrepancy_percent": 35, "temp_anomaly": 0, "failed_scans": 4, "label": 1},
        ]
    )
    rf_metrics = AIService.train_random_forest_from_df(risk_df, data_source="unit_test_csv")
    assert rf_metrics["sample_count"] == 8
    assert 0.0 <= rf_metrics["accuracy"] <= 1.0
    assert set(rf_metrics["feature_importances"].keys()) == {
        "supplier_rating",
        "price_discrepancy_percent",
        "temp_anomaly",
        "failed_scans",
    }
