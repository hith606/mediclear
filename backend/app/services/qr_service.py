import qrcode
import io
import base64
from typing import Optional

from app.core.config import settings
from app.core.security import sign_serial


class QRService:
    @staticmethod
    def _build_qr_image(serial_number: str, base_url: Optional[str] = None, signature: Optional[str] = None):
        """Build a Pillow QR image encoding the signed verification URL."""
        if not base_url:
            base_url = f"{settings.FRONTEND_URL.rstrip('/')}/verify"

        sig = signature or sign_serial(serial_number)
        verification_link = f"{base_url}?serial={serial_number}&sig={sig}"

        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_L,
            box_size=10,
            border=4,
        )
        qr.add_data(verification_link)
        qr.make(fit=True)
        return qr.make_image(fill_color="black", back_color="white")

    @staticmethod
    def generate_qr_base64(serial_number: str, base_url: Optional[str] = None, signature: Optional[str] = None) -> str:
        """
        Generates a signed QR code for a given serial number and verification URL,
        returning it as a base64 encoded PNG string.
        """
        img = QRService._build_qr_image(serial_number, base_url=base_url, signature=signature)
        buffered = io.BytesIO()
        img.save(buffered, format="PNG")
        img_str = base64.b64encode(buffered.getvalue()).decode()
        return f"data:image/png;base64,{img_str}"

    @staticmethod
    def generate_qr_bytes(serial_number: str, base_url: Optional[str] = None, signature: Optional[str] = None) -> bytes:
        """
        Generates raw PNG bytes of the signed QR code.
        """
        img = QRService._build_qr_image(serial_number, base_url=base_url, signature=signature)
        buffered = io.BytesIO()
        img.save(buffered, format="PNG")
        return buffered.getvalue()
