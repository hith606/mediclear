import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import List, Optional
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.database import get_database
from app.core.security import create_access_token, decode_access_token, get_password_hash, verify_password
from app.models.user import Token, UserCreate, UserResponse, UserRole, UserStatus, UserUpdate
from app.services.notification_service import NotificationService
from app.services.realtime_service import realtime_manager

router = APIRouter()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login-form", auto_error=False)


class UserLogin(BaseModel):
    username: str
    password: str


class OTPVerifyRequest(BaseModel):
    username_or_email: str
    otp_code: str = Field(..., min_length=6, max_length=6)


class ResendOTPRequest(BaseModel):
    username_or_email: str
    purpose: str = Field(..., pattern="^(login|register|password_reset)$")


class ForgotPasswordRequest(BaseModel):
    username_or_email: str


class PasswordReset(BaseModel):
    username_or_email: str
    otp_code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=6)


class UserApprovalRequest(BaseModel):
    user_id: str
    approve: bool


class TestEmailRequest(BaseModel):
    to_email: Optional[str] = None


def _hash_otp(otp: str, email: str, purpose: str) -> str:
    payload = f"{otp}:{email.lower()}:{purpose}:{settings.SECRET_KEY}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "***"
    else:
        masked_local = local[:2] + "*" * min(5, len(local) - 2)
    return f"{masked_local}@{domain}"


async def _find_user_by_identifier(db, identifier: str) -> Optional[dict]:
    ident = identifier.strip()
    return await db.users.find_one({"$or": [{"username": ident}, {"email": ident.lower()}]})


async def _create_and_send_otp(db, user: dict, purpose: str) -> tuple[bool, str]:
    now = datetime.now(timezone.utc)
    recent = await db.auth_otps.find_one(
        {"email": user["email"].lower(), "purpose": purpose, "used": False},
        sort=[("created_at", -1)],
    )
    if recent and recent.get("created_at"):
        created_at = recent["created_at"]
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        if (now - created_at).total_seconds() < 20:
            raise HTTPException(
                status_code=429,
                detail="Please wait at least 20 seconds before requesting another verification code.",
            )

    # Invalidate prior unused OTPs for same email & purpose
    await db.auth_otps.update_many(
        {"email": user["email"].lower(), "purpose": purpose, "used": False},
        {"$set": {"used": True}},
    )

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = now + timedelta(minutes=settings.OTP_EXPIRE_MINUTES)

    await db.auth_otps.insert_one(
        {
            "user_id": str(user["_id"]),
            "username": user["username"],
            "email": user["email"].lower(),
            "purpose": purpose,
            "otp_hash": _hash_otp(otp_code, user["email"], purpose),
            "attempts": 0,
            "max_attempts": 5,
            "used": False,
            "created_at": now,
            "expires_at": expires_at,
        }
    )

    return await NotificationService.send_auth_otp_email(
        to_email=user["email"],
        full_name=user.get("full_name", user["username"]),
        otp_code=otp_code,
        purpose=purpose,
        expires_minutes=settings.OTP_EXPIRE_MINUTES,
    )


async def _verify_otp(db, user: dict, purpose: str, otp_code: str) -> None:
    now = datetime.now(timezone.utc)
    record = await db.auth_otps.find_one(
        {"email": user["email"].lower(), "purpose": purpose, "used": False},
        sort=[("created_at", -1)],
    )
    if not record:
        raise HTTPException(status_code=400, detail="No active verification code found. Please request a new code.")

    expires_at = record["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        await db.auth_otps.update_one({"_id": record["_id"]}, {"$set": {"used": True}})
        raise HTTPException(status_code=400, detail="Verification code has expired. Please request a new code.")

    if record.get("attempts", 0) >= record.get("max_attempts", 5):
        await db.auth_otps.update_one({"_id": record["_id"]}, {"$set": {"used": True}})
        raise HTTPException(status_code=429, detail="Too many invalid attempts. Please request a new verification code.")

    expected_hash = _hash_otp(otp_code.strip(), user["email"], purpose)
    if not secrets.compare_digest(expected_hash, record["otp_hash"]):
        await db.auth_otps.update_one({"_id": record["_id"]}, {"$inc": {"attempts": 1}})
        remaining = max(0, record.get("max_attempts", 5) - (record.get("attempts", 0) + 1))
        raise HTTPException(status_code=400, detail=f"Invalid verification code. {remaining} attempts remaining.")

    await db.auth_otps.update_one({"_id": record["_id"]}, {"$set": {"used": True, "verified_at": now}})


async def get_current_user(token: str = Depends(oauth2_scheme)) -> dict:
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please log in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    username: str = payload.get("sub")
    db = get_database()
    user = await db.users.find_one({"username": username})
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    return user


async def get_approved_user(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user["role"] != UserRole.CONSUMER and current_user["status"] != UserStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your account status is currently: '{current_user['status']}'. Access is restricted until approved by a Regulatory Authority.",
        )
    return current_user


def require_role(allowed_roles: List[UserRole]):
    async def role_checker(user: dict = Depends(get_approved_user)):
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Access limited to roles: {[r.value for r in allowed_roles]}",
            )
        return user

    return role_checker


async def log_activity(username: str, role: str, action: str, details: str, user_id: str = None):
    db = get_database()
    now = datetime.now(timezone.utc)
    doc = {
        "user_id": str(user_id) if user_id else None,
        "username": username,
        "role": role,
        "action": action,
        "details": details,
        "timestamp": now,
    }
    res = await db.activity_logs.insert_one(doc)
    await realtime_manager.broadcast(
        "ACTIVITY_LOG",
        {
            "_id": str(res.inserted_id),
            "username": username,
            "role": role,
            "action": action,
            "details": details,
            "timestamp": now.isoformat(),
        },
        roles={UserRole.REGULATOR.value},
        user_ids={str(user_id)} if user_id else None,
    )


@router.get("/notification-config")
async def get_notification_config():
    return {
        "smtp_configured": NotificationService.is_smtp_configured(),
        "smtp_host": settings.SMTP_HOST,
        "mock_mode": settings.MOCK_NOTIFICATIONS,
        "require_login_otp": settings.REQUIRE_EMAIL_OTP_ON_LOGIN,
        "require_email_verification": settings.REQUIRE_EMAIL_VERIFICATION_ON_REGISTER,
        "otp_expire_minutes": settings.OTP_EXPIRE_MINUTES,
    }


@router.post("/test-email")
async def send_test_email(req: TestEmailRequest, user: dict = Depends(get_current_user)):
    target = req.to_email or user["email"]
    ok, detail = await NotificationService.send_email_async(
        to_email=target,
        subject="[MediClear] SMTP Authentication Test",
        body=(
            f"Hello {user.get('full_name', user['username'])},\n\n"
            "Your MediClear real-time SMTP email authentication & alert delivery is working properly.\n"
        ),
    )
    if not ok:
        raise HTTPException(status_code=503, detail=f"Email delivery failed: {detail}")
    return {"message": f"Test email sent successfully to {_mask_email(target)}."}


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(user_in: UserCreate):
    db = get_database()

    if await db.users.find_one({"username": user_in.username}):
        raise HTTPException(status_code=400, detail="Username already registered.")

    normalized_email = user_in.email.lower()
    if await db.users.find_one({"email": normalized_email}):
        raise HTTPException(status_code=400, detail="Email already registered.")

    initial_status = UserStatus.APPROVED
    if user_in.role in [UserRole.MANUFACTURER, UserRole.DISTRIBUTOR, UserRole.PHARMACY]:
        initial_status = UserStatus.PENDING

    user_dict = user_in.model_dump()
    user_dict["email"] = normalized_email
    user_dict["hashed_password"] = get_password_hash(user_dict.pop("password"))
    user_dict["status"] = initial_status
    user_dict["is_active"] = True
    user_dict["email_verified"] = not settings.REQUIRE_EMAIL_VERIFICATION_ON_REGISTER
    user_dict["two_factor_enabled"] = True
    user_dict["created_at"] = datetime.now(timezone.utc)

    result = await db.users.insert_one(user_dict)
    user_dict["_id"] = str(result.inserted_id)

    otp_sent = False
    otp_err = None
    if settings.REQUIRE_EMAIL_VERIFICATION_ON_REGISTER:
        otp_sent, err_msg = await _create_and_send_otp(db, user_dict, "register")
        if not otp_sent:
            otp_err = err_msg

    await log_activity(
        username=user_in.username,
        role=user_in.role,
        action="USER_REGISTER",
        details=f"Registered user with status: {initial_status.value}",
        user_id=user_dict["_id"],
    )

    if initial_status == UserStatus.PENDING:
        await realtime_manager.broadcast(
            "USER_PENDING_APPROVAL",
            {
                "user_id": user_dict["_id"],
                "username": user_in.username,
                "role": user_in.role.value,
                "organization": user_in.organization,
            },
            roles={UserRole.REGULATOR.value},
        )
        regulators = [r["email"] async for r in db.users.find({"role": UserRole.REGULATOR.value}, {"email": 1})]
        await NotificationService.send_security_alert(
            regulators,
            subject=f"[MediClear] New B2B Node Awaiting Approval: {user_in.username}",
            body=(
                f"A new {user_in.role.value} account ({user_in.full_name} / {user_in.organization}) "
                f"registered and is waiting for Regulatory Authority review."
            ),
        )

    user_dict["otp_sent"] = otp_sent
    user_dict["otp_delivery_error"] = otp_err
    return user_dict


@router.post("/verify-email")
async def verify_email(req: OTPVerifyRequest):
    db = get_database()
    user = await _find_user_by_identifier(db, req.username_or_email)
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    await _verify_otp(db, user, "register", req.otp_code)
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"email_verified": True}})

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="EMAIL_VERIFIED",
        details="User verified email address via OTP.",
        user_id=str(user["_id"]),
    )
    return {"message": "Email verified successfully. You can now sign in."}


@router.post("/resend-otp")
async def resend_otp(req: ResendOTPRequest):
    db = get_database()
    user = await _find_user_by_identifier(db, req.username_or_email)
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    ok, err = await _create_and_send_otp(db, user, req.purpose)
    if not ok:
        raise HTTPException(
            status_code=503,
            detail=f"Could not send authentication email: {err}. Configure SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
        )

    return {
        "message": f"A new 6-digit verification code was sent to {_mask_email(user['email'])}.",
        "email_masked": _mask_email(user["email"]),
        "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
    }


@router.post("/login", response_model=Token)
async def login_json(user_in: UserLogin):
    db = get_database()
    user = await _find_user_by_identifier(db, user_in.username)

    if not user or not verify_password(user_in.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
        )

    if not user.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated.",
        )

    # If user explicitly registered unverified, enforce email verification OTP
    if settings.REQUIRE_EMAIL_VERIFICATION_ON_REGISTER and user.get("email_verified") is False:
        ok, err = await _create_and_send_otp(db, user, "register")
        if not ok:
            raise HTTPException(
                status_code=503,
                detail=f"Email verification required, but SMTP failed: {err}. Configure SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
            )
        return {
            "access_token": None,
            "token_type": "bearer",
            "role": user["role"],
            "username": user["username"],
            "status": user["status"],
            "requires_otp": True,
            "otp_purpose": "register",
            "email_masked": _mask_email(user["email"]),
            "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
            "message": f"Email verification code sent to {_mask_email(user['email'])}.",
        }

    # Send 2FA login OTP to user's email
    if settings.REQUIRE_EMAIL_OTP_ON_LOGIN and user.get("two_factor_enabled", True):
        ok, err = await _create_and_send_otp(db, user, "login")
        if not ok:
            raise HTTPException(
                status_code=503,
                detail=f"Authentication email could not be sent: {err}. Configure SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
            )
        return {
            "access_token": None,
            "token_type": "bearer",
            "role": user["role"],
            "username": user["username"],
            "status": user["status"],
            "requires_otp": True,
            "otp_purpose": "login",
            "email_masked": _mask_email(user["email"]),
            "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
            "message": f"Authentication code sent to {_mask_email(user['email'])}.",
        }

    access_token = create_access_token(subject=user["username"], role=user["role"])
    await log_activity(
        username=user["username"],
        role=user["role"],
        action="USER_LOGIN",
        details="User logged in successfully",
        user_id=str(user["_id"]),
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user["role"],
        "username": user["username"],
        "status": user["status"],
        "requires_otp": False,
    }


@router.post("/verify-login-otp", response_model=Token)
async def verify_login_otp(req: OTPVerifyRequest):
    db = get_database()
    user = await _find_user_by_identifier(db, req.username_or_email)
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    purpose = "register" if user.get("email_verified") is False else "login"
    await _verify_otp(db, user, purpose, req.otp_code)

    if purpose == "register":
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"email_verified": True}})

    access_token = create_access_token(subject=user["username"], role=user["role"])
    await log_activity(
        username=user["username"],
        role=user["role"],
        action="USER_LOGIN",
        details="User authenticated via email OTP.",
        user_id=str(user["_id"]),
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user["role"],
        "username": user["username"],
        "status": user["status"],
        "requires_otp": False,
    }


@router.post("/login-form", response_model=Token)
async def login_form(form_data: OAuth2PasswordRequestForm = Depends()):
    db = get_database()
    user = await _find_user_by_identifier(db, form_data.username)

    if not user or not verify_password(form_data.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
        )

    access_token = create_access_token(subject=user["username"], role=user["role"])
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user["role"],
        "username": user["username"],
        "status": user["status"],
        "requires_otp": False,
    }


@router.get("/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    user["_id"] = str(user["_id"])
    return user


@router.put("/me", response_model=UserResponse)
async def update_me(user_update: UserUpdate, user: dict = Depends(get_current_user)):
    db = get_database()
    update_data = user_update.model_dump(exclude_unset=True)

    if "password" in update_data:
        update_data["hashed_password"] = get_password_hash(update_data.pop("password"))

    if update_data:
        await db.users.update_one({"_id": user["_id"]}, {"$set": update_data})
        user = await db.users.find_one({"_id": user["_id"]})

    user["_id"] = str(user["_id"])
    await log_activity(
        username=user["username"],
        role=user["role"],
        action="USER_UPDATE_PROFILE",
        details="Updated user profile details",
        user_id=user["_id"],
    )
    return user


@router.post("/forgot-password")
async def forgot_password(req: ForgotPasswordRequest):
    db = get_database()
    user = await _find_user_by_identifier(db, req.username_or_email)
    if not user:
        raise HTTPException(status_code=404, detail="No account matching that username or email was found.")

    ok, err = await _create_and_send_otp(db, user, "password_reset")
    if not ok:
        raise HTTPException(
            status_code=503,
            detail=f"Failed to send password reset code: {err}. Configure SMTP_USERNAME and SMTP_PASSWORD in backend/.env.",
        )

    return {
        "message": f"Password reset verification code sent to {_mask_email(user['email'])}.",
        "email_masked": _mask_email(user["email"]),
        "expires_in_minutes": settings.OTP_EXPIRE_MINUTES,
    }


@router.post("/reset-password")
async def reset_password(reset_in: PasswordReset):
    db = get_database()
    user = await _find_user_by_identifier(db, reset_in.username_or_email)
    if not user:
        raise HTTPException(status_code=404, detail="User account was not found.")

    await _verify_otp(db, user, "password_reset", reset_in.otp_code)

    hashed = get_password_hash(reset_in.new_password)
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"hashed_password": hashed}})

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="USER_PASSWORD_RESET",
        details="Password reset verified via email OTP and updated",
        user_id=str(user["_id"]),
    )
    return {"message": "Password updated successfully."}


@router.get("/pending-approvals", response_model=List[UserResponse])
async def get_pending_users(user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    cursor = db.users.find({"status": UserStatus.PENDING})
    pending_users = []
    async for u in cursor:
        u["_id"] = str(u["_id"])
        pending_users.append(u)
    return pending_users


@router.post("/approve")
async def approve_user(req: UserApprovalRequest, user: dict = Depends(require_role([UserRole.REGULATOR]))):
    db = get_database()
    if not ObjectId.is_valid(req.user_id):
        raise HTTPException(status_code=400, detail="Invalid User ID structure.")

    target_user = await db.users.find_one({"_id": ObjectId(req.user_id)})
    if not target_user:
        raise HTTPException(status_code=404, detail="User target not found.")

    new_status = UserStatus.APPROVED if req.approve else UserStatus.REJECTED
    await db.users.update_one({"_id": ObjectId(req.user_id)}, {"$set": {"status": new_status}})

    await NotificationService.send_approval_status_email(
        to_email=target_user["email"],
        full_name=target_user.get("full_name", target_user["username"]),
        role=target_user["role"],
        approved=req.approve,
    )

    await realtime_manager.broadcast(
        "USER_APPROVAL_UPDATED",
        {
            "user_id": req.user_id,
            "username": target_user["username"],
            "status": new_status.value,
        },
        roles={UserRole.REGULATOR.value},
        user_ids={req.user_id},
    )

    await log_activity(
        username=user["username"],
        role=user["role"],
        action="USER_APPROVAL_DECISION",
        details=f"Set status of '{target_user['username']}' to '{new_status.value}'",
        user_id=str(user["_id"]),
    )
    return {"message": f"User status set to {new_status.value}"}


@router.get("/activity-logs")
async def get_activity_logs(user: dict = Depends(get_approved_user), limit: int = 50):
    db = get_database()
    query = {}
    if user["role"] != UserRole.REGULATOR:
        query = {"username": user["username"]}

    cursor = db.activity_logs.find(query).sort("timestamp", -1).limit(limit)
    logs = []
    async for l in cursor:
        l["_id"] = str(l["_id"])
        l["timestamp"] = l["timestamp"].isoformat()
        logs.append(l)
    return logs


@router.get("/partners", response_model=List[UserResponse])
async def get_approved_partners(role: Optional[str] = None, user: dict = Depends(get_approved_user)):
    db = get_database()
    query = {"status": UserStatus.APPROVED.value}
    if role:
        query["role"] = role
    cursor = db.users.find(query)
    partners = []
    async for u in cursor:
        u["_id"] = str(u["_id"])
        partners.append(u)
    return partners
