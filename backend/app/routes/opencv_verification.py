from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.core.database import get_database
from app.routes.auth import get_approved_user
from app.services.opencv_service import OpenCVService

router = APIRouter()


@router.post("/verify-package")
async def verify_package_image(
    file: UploadFile = File(...),
    reference_file: Optional[UploadFile] = File(None),
    medicine_sku: Optional[str] = Form(None),
    user: dict = Depends(get_approved_user),
):
    """
    Compares an uploaded medicine packaging photo against a real registered catalog
    reference image or an uploaded reference image using OpenCV ORB/HSV/Contour + EasyOCR.
    """
    db = get_database()

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File uploaded is not an image.")

    try:
        image_bytes = await file.read()
        ref_bytes = None
        if reference_file is not None:
            if not reference_file.content_type or not reference_file.content_type.startswith("image/"):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reference file must be an image.")
            ref_bytes = await reference_file.read()

        reference_path = None
        medicine = None
        if medicine_sku:
            medicine = await db.medicines.find_one({"sku": medicine_sku})
            if medicine:
                if "_id" in medicine:
                    medicine["_id"] = str(medicine["_id"])
                if medicine.get("package_image_url"):
                    reference_path = medicine["package_image_url"]

        return OpenCVService.process_and_compare(
            uploaded_image_bytes=image_bytes,
            reference_image_path=reference_path,
            reference_image_bytes=ref_bytes,
            medicine_profile=medicine,
        )
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Image verification failed: {str(e)}")
