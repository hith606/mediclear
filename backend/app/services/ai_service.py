import logging
import math
import os
import pickle
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

logger = logging.getLogger("mediclear.ai")

MODEL_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "models_saved")
os.makedirs(MODEL_DIR, exist_ok=True)

ISOLATION_FOREST_PATH = os.path.join(MODEL_DIR, "isolation_forest.pkl")
RANDOM_FOREST_PATH = os.path.join(MODEL_DIR, "random_forest.pkl")

SCAN_FEATURE_COLUMNS = [
    "scan_count",
    "hours_since_last_scan",
    "distance_km",
    "is_expired",
    "location_count",
]

RISK_FEATURE_COLUMNS = [
    "supplier_rating",
    "price_discrepancy_percent",
    "temp_anomaly",
    "failed_scans",
]


def calculate_haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates great-circle distance in kilometers between two lat/lng coordinates."""
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c


class AIService:
    _iso_forest: Optional[IsolationForest] = None
    _random_forest: Optional[RandomForestClassifier] = None

    @classmethod
    def load_models(cls) -> None:
        try:
            if os.path.exists(ISOLATION_FOREST_PATH):
                with open(ISOLATION_FOREST_PATH, "rb") as f:
                    cls._iso_forest = pickle.load(f)
                logger.info("AI Isolation Forest model loaded successfully.")
            else:
                logger.warning("Isolation Forest model file not found. Rule-based fallback active until trained.")

            if os.path.exists(RANDOM_FOREST_PATH):
                with open(RANDOM_FOREST_PATH, "rb") as f:
                    cls._random_forest = pickle.load(f)
                logger.info("AI Random Forest classifier loaded successfully.")
            else:
                logger.warning("Random Forest classifier file not found. Rule-based fallback active until trained.")
        except Exception as e:
            logger.error(f"Error loading models: {e}")

    @classmethod
    def get_loaded_status(cls) -> Dict[str, Any]:
        return {
            "isolation_forest_loaded": cls._iso_forest is not None,
            "random_forest_loaded": cls._random_forest is not None,
            "isolation_forest_file_exists": os.path.exists(ISOLATION_FOREST_PATH),
            "random_forest_file_exists": os.path.exists(RANDOM_FOREST_PATH),
        }

    @classmethod
    def train_isolation_forest_from_df(
        cls, df: pd.DataFrame, data_source: str = "real_data"
    ) -> Dict[str, Any]:
        missing = [c for c in SCAN_FEATURE_COLUMNS if c not in df.columns]
        if missing:
            raise ValueError(f"Missing required scan feature columns: {missing}")

        clean_df = df.dropna(subset=SCAN_FEATURE_COLUMNS).copy()
        if len(clean_df) < 5:
            raise ValueError(
                f"At least 5 valid scan rows are required to train Isolation Forest (found {len(clean_df)})."
            )

        X = clean_df[SCAN_FEATURE_COLUMNS].astype(float).values

        contamination: Any = "auto"
        label_col = next((c for c in ["is_anomaly", "label"] if c in clean_df.columns), None)
        if label_col is not None:
            y_true = clean_df[label_col].astype(int).values
            anom_ratio = float(np.mean(y_true == 1))
            if 0.0 < anom_ratio < 0.5:
                contamination = round(max(0.01, min(0.45, anom_ratio)), 4)

        clf = IsolationForest(n_estimators=150, contamination=contamination, random_state=42)
        clf.fit(X)

        with open(ISOLATION_FOREST_PATH, "wb") as f:
            pickle.dump(clf, f)
        cls._iso_forest = clf

        preds = clf.predict(X)  # -1 anomaly, 1 normal
        predicted_anomalies = int(np.sum(preds == -1))

        metrics: Dict[str, Any] = {
            "model_name": "isolation_forest",
            "data_source": data_source,
            "sample_count": int(len(clean_df)),
            "predicted_anomalies": predicted_anomalies,
            "contamination": contamination,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "features": SCAN_FEATURE_COLUMNS,
        }

        if label_col is not None and len(np.unique(clean_df[label_col].astype(int).values)) > 1:
            y_true = clean_df[label_col].astype(int).values
            y_pred = (preds == -1).astype(int)
            metrics.update(
                {
                    "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
                    "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
                    "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
                    "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
                }
            )

        return metrics

    @classmethod
    def train_random_forest_from_df(
        cls, df: pd.DataFrame, data_source: str = "real_data"
    ) -> Dict[str, Any]:
        required = RISK_FEATURE_COLUMNS + ["label"]
        missing = [c for c in required if c not in df.columns]
        if missing:
            raise ValueError(f"Missing required transaction risk columns: {missing}")

        clean_df = df.dropna(subset=required).copy()
        if len(clean_df) < 6:
            raise ValueError(
                f"At least 6 valid labeled rows are required to train Random Forest (found {len(clean_df)})."
            )

        X = clean_df[RISK_FEATURE_COLUMNS].astype(float).values
        y = clean_df["label"].astype(int).values

        unique_classes = np.unique(y)
        if len(unique_classes) < 2:
            raise ValueError(
                "Training data must include both Authentic (0) and Counterfeit/High-Risk (1) labeled records."
            )

        n_low = int(np.sum(y == 0))
        n_high = int(np.sum(y == 1))

        clf = RandomForestClassifier(n_estimators=150, class_weight="balanced", random_state=42)

        # Use stratified split if enough samples per class, otherwise evaluate via full-sample after fit
        can_split = len(clean_df) >= 12 and min(n_low, n_high) >= 2
        if can_split:
            X_train, X_test, y_train, y_test = train_test_split(
                X, y, test_size=0.25, stratify=y, random_state=42
            )
            clf.fit(X_train, y_train)
            y_pred = clf.predict(X_test)
            eval_split = "holdout_test_25pct"
            y_eval = y_test
        else:
            clf.fit(X, y)
            y_pred = clf.predict(X)
            eval_split = "in_sample_small_dataset"
            y_eval = y

        # Refit on all real data after computing holdout metrics for production inference
        if can_split:
            clf.fit(X, y)

        with open(RANDOM_FOREST_PATH, "wb") as f:
            pickle.dump(clf, f)
        cls._random_forest = clf

        importances = {
            col: round(float(imp), 4) for col, imp in zip(RISK_FEATURE_COLUMNS, clf.feature_importances_)
        }

        return {
            "model_name": "random_forest",
            "data_source": data_source,
            "sample_count": int(len(clean_df)),
            "class_distribution": {"authentic_0": n_low, "high_risk_1": n_high},
            "evaluation_split": eval_split,
            "accuracy": round(float(accuracy_score(y_eval, y_pred)), 4),
            "precision": round(float(precision_score(y_eval, y_pred, zero_division=0)), 4),
            "recall": round(float(recall_score(y_eval, y_pred, zero_division=0)), 4),
            "f1_score": round(float(f1_score(y_eval, y_pred, zero_division=0)), 4),
            "feature_importances": importances,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "features": RISK_FEATURE_COLUMNS,
        }

    @classmethod
    async def build_real_datasets_from_mongo(cls, db) -> Tuple[pd.DataFrame, pd.DataFrame]:
        """Extracts real scan and transaction feature datasets directly from MongoDB collections."""
        now = datetime.now(timezone.utc)

        batches_by_num: Dict[str, dict] = {}
        async for b in db.batches.find():
            batches_by_num[b["batch_number"]] = b

        reports_by_serial: Dict[str, List[dict]] = {}
        reports_by_batch: Dict[str, List[dict]] = {}
        all_reports: List[dict] = []
        async for r in db.counterfeit_reports.find():
            all_reports.append(r)
            sn = r.get("serial_number")
            bn = r.get("batch_number")
            if sn:
                reports_by_serial.setdefault(sn, []).append(r)
            if bn:
                reports_by_batch.setdefault(bn, []).append(r)

        # 1. Build real scan anomaly dataset from db.scans
        scan_rows: List[Dict[str, Any]] = []
        scans_by_batch: Dict[str, List[dict]] = {}
        async for s in db.scans.find():
            bn = s.get("batch_number", "")
            scans_by_batch.setdefault(bn, []).append(s)

            scan_count = int(s.get("scan_count", 0))
            timestamps = s.get("timestamps", []) or []
            locations = s.get("locations", []) or []

            # Compute minimum interval (hours) between consecutive scans
            hours_since_last = 24.0
            if len(timestamps) >= 2:
                normalized_ts = []
                for ts in timestamps:
                    if isinstance(ts, datetime):
                        normalized_ts.append(ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc))
                if len(normalized_ts) >= 2:
                    diffs = [
                        max(0.0, (normalized_ts[i] - normalized_ts[i - 1]).total_seconds() / 3600.0)
                        for i in range(1, len(normalized_ts))
                    ]
                    hours_since_last = min(diffs)

            # Compute maximum distance between consecutive scan coordinates
            max_dist = 0.0
            if len(locations) >= 2:
                for i in range(1, len(locations)):
                    prev_loc, curr_loc = locations[i - 1], locations[i]
                    if all(k in prev_loc for k in ("lat", "lng")) and all(k in curr_loc for k in ("lat", "lng")):
                        d = calculate_haversine_distance(
                            float(prev_loc["lat"]),
                            float(prev_loc["lng"]),
                            float(curr_loc["lat"]),
                            float(curr_loc["lng"]),
                        )
                        max_dist = max(max_dist, d)

            batch = batches_by_num.get(bn)
            is_expired = 0
            if batch and batch.get("expiry_date"):
                exp_dt = batch["expiry_date"]
                if exp_dt.tzinfo is None:
                    exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                is_expired = 1 if now > exp_dt else 0

            distinct_locs = len({loc.get("name") for loc in locations if loc.get("name")})
            serial_reports = reports_by_serial.get(s.get("serial_number", ""), [])
            confirmed_fake = any(r.get("status") == "Confirmed Counterfeit" for r in serial_reports)
            is_anom = 1 if (s.get("is_anomaly") or confirmed_fake) else 0

            scan_rows.append(
                {
                    "scan_count": scan_count,
                    "hours_since_last_scan": round(hours_since_last, 4),
                    "distance_km": round(max_dist, 2),
                    "is_expired": is_expired,
                    "location_count": max(1, distinct_locs) if scan_count > 0 else 0,
                    "is_anomaly": is_anom,
                }
            )

        # 2. Build real transaction risk dataset from batches, shipments & reports
        shipments_by_batch: Dict[str, List[dict]] = {}
        async for sh in db.shipments.find():
            shipments_by_batch.setdefault(sh.get("batch_number", ""), []).append(sh)

        # Compute real manufacturer rating dynamically from historical batches & recalls
        mfg_stats: Dict[str, Dict[str, int]] = {}
        for b in batches_by_num.values():
            mid = b.get("manufacturer_id", "unknown")
            st = mfg_stats.setdefault(mid, {"total": 0, "recalled": 0, "anomalies": 0})
            st["total"] += 1
            if b.get("status") == "Recalled":
                st["recalled"] += 1
            bn = b.get("batch_number", "")
            st["anomalies"] += sum(1 for sc in scans_by_batch.get(bn, []) if sc.get("is_anomaly"))

        risk_rows: List[Dict[str, Any]] = []
        for bn, b in batches_by_num.items():
            mid = b.get("manufacturer_id", "unknown")
            st = mfg_stats.get(mid, {"total": 1, "recalled": 0, "anomalies": 0})
            recall_ratio = st["recalled"] / max(1, st["total"])
            computed_rating = max(25.0, min(100.0, 98.0 - (recall_ratio * 45.0) - (st["anomalies"] * 4.0)))
            supplier_rating = float(b.get("supplier_rating", computed_rating))

            price_disc = float(b.get("price_discrepancy_percent", 0.0))
            temp_anom = 1 if b.get("transit_temp_anomaly") else 0
            for sh in shipments_by_batch.get(bn, []):
                if sh.get("transit_temp_anomaly"):
                    temp_anom = 1
                if sh.get("price_discrepancy_percent") is not None:
                    price_disc = max(price_disc, float(sh["price_discrepancy_percent"]))

            batch_scans = scans_by_batch.get(bn, [])
            anom_scans = sum(1 for sc in batch_scans if sc.get("is_anomaly"))
            batch_reports = reports_by_batch.get(bn, [])
            confirmed_reports = [r for r in batch_reports if r.get("status") == "Confirmed Counterfeit"]
            failed_scans = anom_scans + len(batch_reports)

            is_high_risk = 1 if (b.get("status") == "Recalled" or len(confirmed_reports) > 0 or anom_scans >= 2) else 0

            risk_rows.append(
                {
                    "supplier_rating": round(supplier_rating, 2),
                    "price_discrepancy_percent": round(price_disc, 2),
                    "temp_anomaly": temp_anom,
                    "failed_scans": failed_scans,
                    "label": is_high_risk,
                }
            )

        # Include standalone counterfeit reports (e.g., unregistered counterfeit QR scans)
        for rep in all_reports:
            status_val = rep.get("status", "")
            if status_val in ("Confirmed Counterfeit", "False Alarm"):
                is_fake = 1 if status_val == "Confirmed Counterfeit" else 0
                risk_rows.append(
                    {
                        "supplier_rating": 40.0 if is_fake else 90.0,
                        "price_discrepancy_percent": 25.0 if is_fake else 2.0,
                        "temp_anomaly": 1 if rep.get("risk_level") == "Critical" else 0,
                        "failed_scans": 3 if is_fake else 1,
                        "label": is_fake,
                    }
                )

        return pd.DataFrame(scan_rows), pd.DataFrame(risk_rows)

    @classmethod
    def detect_scan_anomaly(
        cls,
        scan_count: int,
        hours_since_last_scan: float,
        distance_km: float,
        is_expired: bool,
        location_count: int,
    ) -> dict:
        if cls._iso_forest is None:
            cls.load_models()

        is_expired_val = 1.0 if is_expired else 0.0
        features = np.array(
            [[scan_count, hours_since_last_scan, distance_km, is_expired_val, location_count]], dtype=float
        )

        reasons = []
        is_rule_anomaly = False
        confidence = 0.5

        if scan_count > 5:
            reasons.append("High scan count (possible duplicate QR copy)")
            is_rule_anomaly = True
            confidence = min(0.95, 0.5 + (scan_count * 0.08))
        if distance_km > 100 and hours_since_last_scan < 1.0:
            reasons.append(f"Impossible travel distance ({distance_km:.1f} km in {hours_since_last_scan:.2f} hours)")
            is_rule_anomaly = True
            confidence = 0.99
        if is_expired:
            reasons.append("Medicine batch is expired")
            is_rule_anomaly = True
            confidence = max(confidence, 0.9)
        if location_count > 2:
            reasons.append(f"QR scanned in {location_count} distinct cities")
            is_rule_anomaly = True
            confidence = max(confidence, 0.8)

        if cls._iso_forest is not None:
            try:
                pred = cls._iso_forest.predict(features)[0]
                decision = cls._iso_forest.decision_function(features)[0]
                model_is_anomaly = bool(pred == -1)

                final_anomaly = model_is_anomaly or is_rule_anomaly
                if model_is_anomaly and not reasons:
                    reasons.append("Isolation Forest flagged multivariate scan outlier")
                final_confidence = 0.5 - decision if model_is_anomaly else 0.5 + decision
                final_confidence = float(np.clip(final_confidence, 0.1, 1.0))

                return {
                    "is_anomaly": final_anomaly,
                    "confidence": round(final_confidence, 3),
                    "reason": " | ".join(reasons) if final_anomaly else "Normal scan behavior",
                    "mode": "ml_engine",
                }
            except Exception as e:
                logger.error(f"Error in Isolation Forest prediction: {e}")

        return {
            "is_anomaly": is_rule_anomaly,
            "confidence": round(confidence, 3),
            "reason": " | ".join(reasons) if is_rule_anomaly else "Normal scan behavior",
            "mode": "rule_engine_fallback",
        }

    @classmethod
    def calculate_risk_score(
        cls,
        supplier_rating: float,
        price_discrepancy_percent: float,
        transit_temp_anomaly: bool,
        failed_scans: int,
    ) -> dict:
        if cls._random_forest is None:
            cls.load_models()

        temp_val = 1.0 if transit_temp_anomaly else 0.0
        features = np.array([[supplier_rating, price_discrepancy_percent, temp_val, failed_scans]], dtype=float)

        base_risk = 0.1
        reasons = []
        if supplier_rating < 70:
            base_risk += 0.25
            reasons.append("Low supplier rating")
        if price_discrepancy_percent > 15:
            base_risk += 0.2
            reasons.append(f"Price deviation ({price_discrepancy_percent}%)")
        if transit_temp_anomaly:
            base_risk += 0.35
            reasons.append("Cold chain violation (temperature spike)")
        if failed_scans > 2:
            base_risk += 0.2
            reasons.append(f"Failed scans ({failed_scans})")

        base_risk = min(1.0, base_risk)
        mode = "rule_engine_fallback"

        if cls._random_forest is not None:
            try:
                prob = float(cls._random_forest.predict_proba(features)[0][1])
                risk_score = float((prob + base_risk) / 2.0)
                mode = "ml_engine"
            except Exception as e:
                logger.error(f"Error in Random Forest prediction: {e}")
                risk_score = base_risk
        else:
            risk_score = base_risk

        if risk_score < 0.3:
            level = "Low"
        elif risk_score < 0.6:
            level = "Medium"
        elif risk_score < 0.85:
            level = "High"
        else:
            level = "Critical"

        details = " | ".join(reasons) if reasons else "No risk indicators flagged."
        return {
            "risk_score": round(risk_score, 3),
            "risk_level": level,
            "details": details,
            "mode": mode,
        }


AIService.load_models()
