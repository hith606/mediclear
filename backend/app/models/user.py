from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, Field
from enum import Enum


class UserRole(str, Enum):
    MANUFACTURER = "Manufacturer"
    DISTRIBUTOR = "Distributor"
    PHARMACY = "Pharmacy"
    CONSUMER = "Consumer"
    REGULATOR = "Regulatory Authority"


class UserStatus(str, Enum):
    PENDING = "Pending Approval"
    APPROVED = "Approved"
    REJECTED = "Rejected"


class UserBase(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: EmailStr
    role: UserRole
    full_name: str
    organization: Optional[str] = None
    phone_number: Optional[str] = None
    profile_picture: Optional[str] = None


class UserCreate(UserBase):
    password: str = Field(..., min_length=6)


class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    organization: Optional[str] = None
    phone_number: Optional[str] = None
    password: Optional[str] = None
    profile_picture: Optional[str] = None
    two_factor_enabled: Optional[bool] = None


class UserResponse(UserBase):
    id: str = Field(..., alias="_id")
    status: UserStatus
    created_at: datetime
    is_active: bool
    email_verified: bool = True
    two_factor_enabled: bool = True
    otp_sent: Optional[bool] = None
    otp_delivery_error: Optional[str] = None

    class Config:
        populate_by_name = True
        json_encoders = {
            datetime: lambda dt: dt.isoformat()
        }


class Token(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    role: str
    username: str
    status: str
    requires_otp: bool = False
    otp_purpose: Optional[str] = None
    email_masked: Optional[str] = None
    expires_in_minutes: Optional[int] = None
    message: Optional[str] = None


class TokenData(BaseModel):
    username: Optional[str] = None
    role: Optional[str] = None
