"""
Real-Data Model Training CLI for MediClear.

Trains Isolation Forest and Random Forest models from either:
  1. Real CSV datasets (--scans-csv / --transactions-csv), or
  2. Live MongoDB operational collections (scans, batches, shipments, counterfeit_reports).
"""

import argparse
import asyncio
import json
import sys

import pandas as pd
from motor.motor_asyncio import AsyncIOMotorClient

from app.core.config import settings
from app.services.ai_service import AIService


async def train_from_mongodb() -> None:
    print(f"Connecting to MongoDB at {settings.MONGODB_URL} ({settings.DATABASE_NAME})...")
    client = AsyncIOMotorClient(settings.MONGODB_URL, serverSelectionTimeoutMS=5000)
    db = client[settings.DATABASE_NAME]

    try:
        scan_df, risk_df = await AIService.build_real_datasets_from_mongo(db)
        print(f"Extracted {len(scan_df)} scan records and {len(risk_df)} transaction records from MongoDB.")

        if len(scan_df) >= 5:
            iso_metrics = AIService.train_isolation_forest_from_df(scan_df, data_source="mongodb_live")
            await db.model_metadata.update_one(
                {"model_name": "isolation_forest"}, {"$set": iso_metrics}, upsert=True
            )
            print("Isolation Forest trained on MongoDB data:", json.dumps(iso_metrics, indent=2))
        else:
            print(
                f"Skipped Isolation Forest: found {len(scan_df)} scan records in MongoDB (need >= 5). "
                "Pass --scans-csv <path> or record real QR scans first."
            )

        if len(risk_df) >= 6 and risk_df["label"].nunique() >= 2:
            rf_metrics = AIService.train_random_forest_from_df(risk_df, data_source="mongodb_live")
            await db.model_metadata.update_one(
                {"model_name": "random_forest"}, {"$set": rf_metrics}, upsert=True
            )
            print("Random Forest trained on MongoDB data:", json.dumps(rf_metrics, indent=2))
        else:
            print(
                "Skipped Random Forest: need >= 6 records with both authentic (0) and counterfeit/recalled (1) labels "
                "in MongoDB, or pass --transactions-csv <path>."
            )
    finally:
        client.close()


def train_from_csv(scans_csv: str = None, transactions_csv: str = None) -> None:
    if scans_csv:
        print(f"Loading real scan dataset from {scans_csv}...")
        df_scans = pd.read_csv(scans_csv)
        iso_metrics = AIService.train_isolation_forest_from_df(df_scans, data_source=f"csv:{scans_csv}")
        print("Isolation Forest trained from CSV:", json.dumps(iso_metrics, indent=2))

    if transactions_csv:
        print(f"Loading real transaction risk dataset from {transactions_csv}...")
        df_tx = pd.read_csv(transactions_csv)
        rf_metrics = AIService.train_random_forest_from_df(df_tx, data_source=f"csv:{transactions_csv}")
        print("Random Forest trained from CSV:", json.dumps(rf_metrics, indent=2))


def main() -> int:
    parser = argparse.ArgumentParser(description="Train MediClear AI models on real operational or CSV data.")
    parser.add_argument("--scans-csv", type=str, help="Path to real scan telemetry CSV file.")
    parser.add_argument("--transactions-csv", type=str, help="Path to labeled transaction risk CSV file.")
    args = parser.parse_args()

    if args.scans_csv or args.transactions_csv:
        train_from_csv(args.scans_csv, args.transactions_csv)
    else:
        asyncio.run(train_from_mongodb())
    return 0


if __name__ == "__main__":
    sys.exit(main())
