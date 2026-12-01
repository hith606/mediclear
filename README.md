# AI-Powered Counterfeit Medicine Detection & Pharmaceutical Supply Chain Management System

A real-time, full-stack application designed to track pharmaceuticals, authenticate users via **Email OTP (2FA)**, stream live events over **WebSockets**, identify counterfeit drugs using Machine Learning (**Isolation Forest & Random Forest trained on real operational or CSV data**), verify physical packaging against real reference photos using **OpenCV & EasyOCR**, and coordinate batch recalls.

---

## Key Modules
1. **Email OTP Authentication & RBAC (`/api/v1/auth`)**
   - Roles: `Manufacturer`, `Distributor`, `Pharmacy`, `Consumer`, and `Regulatory Authority`.
   - Real SMTP email delivery for **Registration Email Verification OTP**, **Login 2FA Authentication OTP**, **Password Reset OTP**, **Regulator Approval Notifications**, and **Test Auth Email**.
2. **Real-Time WebSocket Event Hub (`/api/v1/realtime/ws`)**
   - Pushes live notifications and auto-refreshes dashboards on QR scans, AI anomalies, counterfeit reports, shipments, recalls, node approvals, and model retraining.
3. **Medicine Batch Registration, Reference Photos & QR Serialization (`/api/v1/medicine`)**
   - Catalog creation with real reference package image uploads, batch serialization, and bulk CSV import.
4. **Pharmaceutical Supply Chain Tracking (`/api/v1/tracking`)**
   - Chain-of-custody transfers (`Manufacturer -> Distributor -> Pharmacy`), GPS updates, and cold-chain temperature violation logging.
5. **Real-Data AI Counterfeit Detection Engine (`/api/v1/ai`)**
   - Trains **Isolation Forest** and **Random Forest** directly from **live MongoDB records** or **uploaded real CSV datasets** (with accuracy/precision/recall/F1 evaluation metrics and ground-truth report labeling).
6. **OpenCV Package Authenticator (`/api/v1/opencv`)**
   - Compares uploaded photos against real registered reference images (ORB + RANSAC + HSV histogram + contour tamper detection + EasyOCR).
7. **Public Consumer Portal & National Regulatory Dashboard (`/api/v1/consumer`, `/api/v1/regulatory`)**
   - Live browser-geolocation QR verification with real-time AI anomaly checking, QR image upload scanning, real MongoDB monthly trend aggregations, and PDF audit exports.

---

## Real Email Authentication Setup (`backend/.env`)

To receive authentication OTP codes and security alerts in your inbox, configure SMTP in `backend/.env` (example for Gmail using a 16-character Google App Password):

```env
MOCK_NOTIFICATIONS=False
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-email@gmail.com
SMTP_PASSWORD=your-16-char-app-password
SMTP_USE_TLS=True
FROM_EMAIL=your-email@gmail.com
ADMIN_ALERT_EMAIL=your-email@gmail.com
REQUIRE_EMAIL_OTP_ON_LOGIN=True
REQUIRE_EMAIL_VERIFICATION_ON_REGISTER=True
```

---

## Local Setup

### Step 1: Backend
```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
# Train models from live MongoDB data or real CSV datasets:
python -m app.train_models
# Or from CSV files:
# python -m app.train_models --scans-csv path/to/scans.csv --transactions-csv path/to/transactions.csv
uvicorn app.main:app --reload
```
Swagger UI: `http://localhost:8000/api/v1/docs`

### Step 2: Frontend
```bash
cd frontend
npm install
npm run dev
```
App URL: `http://localhost:5173`

### Step 3: Run Tests
```bash
cd backend
pytest tests/
```
