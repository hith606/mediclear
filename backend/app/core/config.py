from typing import Optional
from pydantic_settings import BaseSettings
from pydantic import Field


class Settings(BaseSettings):
    PROJECT_NAME: str = "AI-Powered Counterfeit Medicine Detection System"
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = Field(
        default="change-this-to-a-strong-random-secret-key-in-production",
        validation_alias="SECRET_KEY",
    )
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    MONGODB_URL: str = Field(default="mongodb://localhost:27017", validation_alias="MONGODB_URL")
    DATABASE_NAME: str = Field(default="mediclear", validation_alias="DATABASE_NAME")
    FRONTEND_URL: str = Field(default="http://localhost:5173", validation_alias="FRONTEND_URL")

    # Authentication & OTP Settings
    OTP_EXPIRE_MINUTES: int = Field(default=10, validation_alias="OTP_EXPIRE_MINUTES")
    REQUIRE_EMAIL_OTP_ON_LOGIN: bool = Field(default=True, validation_alias="REQUIRE_EMAIL_OTP_ON_LOGIN")
    REQUIRE_EMAIL_VERIFICATION_ON_REGISTER: bool = Field(
        default=True, validation_alias="REQUIRE_EMAIL_VERIFICATION_ON_REGISTER"
    )

    # Real SMTP Email Configuration (e.g., Gmail App Password, Outlook, Resend SMTP, etc.)
    MOCK_NOTIFICATIONS: bool = Field(default=False, validation_alias="MOCK_NOTIFICATIONS")
    SMTP_HOST: str = Field(default="smtp.gmail.com", validation_alias="SMTP_HOST")
    SMTP_PORT: int = Field(default=587, validation_alias="SMTP_PORT")
    SMTP_USERNAME: str = Field(default="", validation_alias="SMTP_USERNAME")
    SMTP_PASSWORD: str = Field(default="", validation_alias="SMTP_PASSWORD")
    SMTP_USE_TLS: bool = Field(default=True, validation_alias="SMTP_USE_TLS")
    SMTP_USE_SSL: bool = Field(default=False, validation_alias="SMTP_USE_SSL")
    FROM_EMAIL: str = Field(default="", validation_alias="FROM_EMAIL")
    FROM_NAME: str = Field(default="MediClear Security", validation_alias="FROM_NAME")
    ADMIN_ALERT_EMAIL: str = Field(default="", validation_alias="ADMIN_ALERT_EMAIL")

    # Optional SMS / SendGrid overrides
    TWILIO_ACCOUNT_SID: str = Field(default="", validation_alias="TWILIO_ACCOUNT_SID")
    TWILIO_AUTH_TOKEN: str = Field(default="", validation_alias="TWILIO_AUTH_TOKEN")
    TWILIO_FROM_NUMBER: str = Field(default="", validation_alias="TWILIO_FROM_NUMBER")
    SENDGRID_API_KEY: str = Field(default="", validation_alias="SENDGRID_API_KEY")

    # Uploads & Model Storage
    UPLOAD_DIR: str = Field(default="app/uploads", validation_alias="UPLOAD_DIR")

    @property
    def effective_from_email(self) -> str:
        return self.FROM_EMAIL or self.SMTP_USERNAME or "alerts@mediclear.local"

    @property
    def smtp_configured(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_USERNAME and self.SMTP_PASSWORD)

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
