import asyncio
import html
import logging
import smtplib
import ssl
from email.message import EmailMessage
from typing import List, Optional, Tuple

from app.core.config import settings

logger = logging.getLogger("mediclear.notifications")


class NotificationService:
    @staticmethod
    def is_smtp_configured() -> bool:
        return settings.smtp_configured

    @staticmethod
    def _send_smtp_sync(to_email: str, subject: str, body: str, html_body: Optional[str] = None) -> Tuple[bool, str]:
        if settings.MOCK_NOTIFICATIONS:
            logger.info(f"[DEV LOG ONLY - MOCK_NOTIFICATIONS=True] To: {to_email} | Subject: {subject}")
            return True, "Logged (MOCK_NOTIFICATIONS=True)"

        if not settings.smtp_configured:
            msg = "SMTP credentials are not configured (set SMTP_USERNAME and SMTP_PASSWORD in backend/.env)."
            logger.warning(f"Cannot send email to {to_email}: {msg}")
            return False, msg

        try:
            message = EmailMessage()
            message["Subject"] = subject
            message["From"] = f"{settings.FROM_NAME} <{settings.effective_from_email}>"
            message["To"] = to_email
            message.set_content(body)
            if html_body:
                message.add_alternative(html_body, subtype="html")

            context = ssl.create_default_context()
            smtp_password = settings.SMTP_PASSWORD.replace(" ", "").strip()
            if settings.SMTP_USE_SSL:
                with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, context=context, timeout=15) as server:
                    server.login(settings.SMTP_USERNAME, smtp_password)
                    server.send_message(message)
            else:
                with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
                    if settings.SMTP_USE_TLS:
                        server.starttls(context=context)
                    server.login(settings.SMTP_USERNAME, smtp_password)
                    server.send_message(message)

            logger.info(f"Email sent successfully via SMTP to {to_email} ({subject})")
            return True, "sent"
        except Exception as e:
            logger.error(f"Failed to send email via SMTP to {to_email}: {e}")
            return False, str(e)

    @classmethod
    def send_email(cls, to_email: str, subject: str, body: str, html_body: Optional[str] = None) -> bool:
        sent, _ = cls._send_smtp_sync(to_email, subject, body, html_body)
        return sent

    @classmethod
    async def send_email_async(
        cls, to_email: str, subject: str, body: str, html_body: Optional[str] = None
    ) -> Tuple[bool, str]:
        return await asyncio.to_thread(cls._send_smtp_sync, to_email, subject, body, html_body)

    @classmethod
    async def send_auth_otp_email(
        cls,
        to_email: str,
        full_name: str,
        otp_code: str,
        purpose: str,
        expires_minutes: int,
    ) -> Tuple[bool, str]:
        purpose_labels = {
            "login": ("Sign-In Authentication Code", "complete your sign-in to MediClear"),
            "register": ("Verify Your Email Address", "verify your MediClear account email"),
            "password_reset": ("Password Reset Verification Code", "reset your MediClear account password"),
        }
        title, action_desc = purpose_labels.get(
            purpose, ("Authentication Verification Code", "complete your verification")
        )
        safe_name = html.escape(full_name or "User")
        safe_otp = html.escape(otp_code)

        subject = f"[MediClear] {title}: {otp_code}"
        text_body = (
            f"Hello {full_name or 'User'},\n\n"
            f"Use the following 6-digit verification code to {action_desc}:\n\n"
            f"    {otp_code}\n\n"
            f"This code expires in {expires_minutes} minutes.\n"
            f"If you did not request this code, please ignore this email or contact your administrator.\n\n"
            f"— MediClear Supply Chain Security"
        )
        html_body = f"""
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;color:#1e293b;">
          <div style="font-size:18px;font-weight:700;color:#1d4ed8;margin-bottom:8px;">MediClear Security Authentication</div>
          <p style="font-size:14px;line-height:1.5;">Hello <strong>{safe_name}</strong>,</p>
          <p style="font-size:14px;line-height:1.5;">Use the verification code below to {html.escape(action_desc)}:</p>
          <div style="margin:20px 0;padding:16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;text-align:center;">
            <span style="font-family:monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:#1e3a8a;">{safe_otp}</span>
          </div>
          <p style="font-size:12px;color:#64748b;">This code expires in <strong>{expires_minutes} minutes</strong>. Never share this code with anyone.</p>
        </div>
        """
        return await cls.send_email_async(to_email, subject, text_body, html_body)

    @classmethod
    async def send_approval_status_email(
        cls, to_email: str, full_name: str, role: str, approved: bool
    ) -> Tuple[bool, str]:
        status_text = "Approved" if approved else "Rejected"
        subject = f"[MediClear] Account Status Update: {status_text}"
        body = (
            f"Hello {full_name},\n\n"
            f"Your MediClear B2B node registration ({role}) has been reviewed by the Regulatory Authority.\n"
            f"Current Status: {status_text}\n\n"
            f"Sign in at: {settings.FRONTEND_URL}/login\n"
        )
        return await cls.send_email_async(to_email, subject, body)

    @classmethod
    async def send_security_alert(cls, recipients: List[str], subject: str, body: str) -> int:
        unique_emails = {e.strip() for e in recipients if e and "@" in e}
        if settings.ADMIN_ALERT_EMAIL and "@" in settings.ADMIN_ALERT_EMAIL:
            unique_emails.add(settings.ADMIN_ALERT_EMAIL.strip())

        sent_count = 0
        for email in unique_emails:
            ok, _ = await cls.send_email_async(email, subject, body)
            if ok:
                sent_count += 1
        return sent_count

    @staticmethod
    def send_sms(to_phone: str, message: str) -> bool:
        if settings.MOCK_NOTIFICATIONS:
            logger.info(f"[DEV LOG ONLY - MOCK SMS] To: {to_phone} | Message: {message}")
            return True
        if not (settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN and settings.TWILIO_FROM_NUMBER):
            logger.info(f"SMS skipped for {to_phone}: Twilio credentials not configured.")
            return False
        try:
            from twilio.rest import Client  # type: ignore

            client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
            client.messages.create(body=message, from_=settings.TWILIO_FROM_NUMBER, to=to_phone)
            logger.info(f"SMS sent to {to_phone}")
            return True
        except Exception as e:
            logger.error(f"Failed to send SMS to {to_phone}: {e}")
            return False

    @classmethod
    def notify_recall(cls, batch_number: str, stakeholders: list, medicine_name: str):
        subject = f"URGENT: Recall Issued for Batch {batch_number} of {medicine_name}"
        body = (
            f"Please be advised that a recall has been officially registered by the Regulatory Authority "
            f"for Batch Number: {batch_number} (Product: {medicine_name}).\n\n"
            f"If you hold units from this batch in your inventory, suspend all sales immediately and "
            f"initiate returns."
        )
        notified_emails = set()
        for contact in stakeholders:
            email = contact.get("email")
            phone = contact.get("phone_number")
            if email and email not in notified_emails:
                notified_emails.add(email)
                cls.send_email(email, subject, body)
            if phone:
                cls.send_sms(phone, f"URGENT: Batch {batch_number} of {medicine_name} has been recalled. Stop sales immediately.")
        if settings.ADMIN_ALERT_EMAIL and settings.ADMIN_ALERT_EMAIL not in notified_emails:
            cls.send_email(settings.ADMIN_ALERT_EMAIL, subject, body)
