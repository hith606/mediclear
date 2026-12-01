import logging
import os
import re
from typing import Optional

import cv2
import numpy as np

logger = logging.getLogger("mediclear.opencv")

try:
    import easyocr

    EASYOCR_AVAILABLE = True
except ImportError:
    EASYOCR_AVAILABLE = False
    logger.warning("easyocr library not installed. Real OCR text extraction unavailable.")


class OpenCVService:
    _reader = None

    @classmethod
    def get_ocr_reader(cls):
        if not EASYOCR_AVAILABLE:
            return None
        if cls._reader is None:
            try:
                logger.info("Initializing EasyOCR reader...")
                cls._reader = easyocr.Reader(["en"], gpu=False)
                logger.info("EasyOCR reader initialized.")
            except Exception as e:
                logger.error(f"Failed to initialize EasyOCR reader: {e}")
                cls._reader = None
        return cls._reader

    @classmethod
    def process_and_compare(
        cls,
        uploaded_image_bytes: bytes,
        reference_image_path: Optional[str] = None,
        reference_image_bytes: Optional[bytes] = None,
        medicine_profile: Optional[dict] = None,
    ) -> dict:
        """
        Compares an uploaded medicine packaging image against a REAL reference image using:
        1. HSV Color Histogram correlation
        2. ORB feature matching + RANSAC homography validation
        3. Canny edge & contour analysis for packaging tears/tampering
        4. EasyOCR label extraction (no simulated/fake OCR text)
        """
        nparr = np.frombuffer(uploaded_image_bytes, np.uint8)
        img_upload = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img_upload is None:
            raise ValueError("Invalid image format or corrupted file.")

        img_ref = None
        reference_source = None

        if reference_image_bytes:
            ref_arr = np.frombuffer(reference_image_bytes, np.uint8)
            img_ref = cv2.imdecode(ref_arr, cv2.IMREAD_COLOR)
            if img_ref is not None:
                reference_source = "uploaded_reference"
        elif reference_image_path and os.path.exists(reference_image_path):
            img_ref = cv2.imread(reference_image_path, cv2.IMREAD_COLOR)
            if img_ref is not None:
                reference_source = "catalog_reference"

        # 1. Structural Tamper Detection / Contour Analysis (always runs on uploaded image)
        gray = cv2.cvtColor(img_upload, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 50, 150)
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        tamper_detected = False
        tamper_details = "Seal and package structure intact."
        extreme_contours_count = 0
        for c in contours:
            area = cv2.contourArea(c)
            perimeter = cv2.arcLength(c, True)
            if area > 100 and perimeter > 0:
                circularity = 4 * np.pi * area / (perimeter * perimeter)
                if circularity < 0.15:
                    extreme_contours_count += 1

        if extreme_contours_count > 12:
            tamper_detected = True
            tamper_details = (
                f"Detected {extreme_contours_count} irregular edge contours indicating possible tears or tampering."
            )

        # 2. Real OCR Text Extraction (EasyOCR)
        ocr_text = ""
        ocr_engine = "easyocr" if EASYOCR_AVAILABLE else "unavailable"
        reader = cls.get_ocr_reader()
        if reader is not None:
            try:
                results = reader.readtext(gray)
                ocr_text = " ".join([res[1] for res in results]).strip()
            except Exception as e:
                logger.error(f"EasyOCR parsing failed: {e}")

        batch_match = re.search(r"(?:BATCH|B\.?No\.?|LOT)[:\s]+([A-Z0-9\-]+)", ocr_text, re.IGNORECASE)
        expiry_match = re.search(
            r"(?:EXP|EXPIRY|EXP\.?DATE)[:\s]+(\d{2}[-/\s]\d{4}|\d{2}[-/\s]\d{2})", ocr_text, re.IGNORECASE
        )
        strength_match = re.search(r"(\d+\s*(?:mg|ml|mcg))", ocr_text, re.IGNORECASE)

        extracted_fields = {
            "batch_number": batch_match.group(1) if batch_match else "Not detected",
            "expiry_date": expiry_match.group(1) if expiry_match else "Not detected",
            "strength": strength_match.group(1) if strength_match else "Not detected",
            "raw_text": ocr_text if ocr_text else (
                "No readable label text detected." if EASYOCR_AVAILABLE else "EasyOCR package not installed on server."
            ),
            "ocr_engine": ocr_engine,
        }

        # If no real reference image exists, return honest structural/OCR report without faking a comparison
        if img_ref is None:
            sku_label = medicine_profile.get("sku") if medicine_profile else "selected SKU"
            return {
                "reference_available": False,
                "reference_source": None,
                "color_similarity": 0.0,
                "feature_match_score": 0.0,
                "good_keypoints_matched": 0,
                "tamper_detected": tamper_detected,
                "tamper_details": tamper_details,
                "extracted_label_data": extracted_fields,
                "confidence_score": 0.0,
                "verdict": "Reference Image Required",
                "message": (
                    f"No real reference packaging photo is registered for {sku_label}. "
                    "Upload a reference image in Medicine Catalog or provide a reference photo alongside the scan."
                ),
            }

        # 3. Color Histogram Comparison (HSV space) against REAL reference
        hsv_upload = cv2.cvtColor(img_upload, cv2.COLOR_BGR2HSV)
        hsv_ref = cv2.cvtColor(img_ref, cv2.COLOR_BGR2HSV)

        hist_upload = cv2.calcHist([hsv_upload], [0, 1], None, [180, 256], [0, 180, 0, 256])
        hist_ref = cv2.calcHist([hsv_ref], [0, 1], None, [180, 256], [0, 180, 0, 256])

        cv2.normalize(hist_upload, hist_upload, 0, 1, cv2.NORM_MINMAX)
        cv2.normalize(hist_ref, hist_ref, 0, 1, cv2.NORM_MINMAX)

        color_similarity = float(cv2.compareHist(hist_upload, hist_ref, cv2.HISTCMP_CORREL))
        color_similarity = max(0.0, min(1.0, color_similarity))

        # 4. ORB Feature Matching with RANSAC geometric validation
        orb = cv2.ORB_create(nfeatures=1000)
        kp_ref, des_ref = orb.detectAndCompute(img_ref, None)
        kp_up, des_up = orb.detectAndCompute(img_upload, None)

        feature_match_score = 0.0
        good_matches_count = 0

        if des_ref is not None and des_up is not None and len(kp_ref) >= 4 and len(kp_up) >= 4:
            bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
            matches = bf.match(des_ref, des_up)
            good_matches = [m for m in matches if m.distance < 42]

            if len(good_matches) >= 4:
                src_pts = np.float32([kp_ref[m.queryIdx].pt for m in good_matches]).reshape(-1, 1, 2)
                dst_pts = np.float32([kp_up[m.trainIdx].pt for m in good_matches]).reshape(-1, 1, 2)
                _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
                good_matches_count = int(np.sum(mask)) if mask is not None else 0
            else:
                good_matches_count = len(good_matches)

            feature_match_score = min(1.0, good_matches_count / 30.0)

        is_wrong_image = good_matches_count < 10
        adjusted_color_similarity = color_similarity * 0.25 if is_wrong_image else color_similarity

        # 5. Pixel alteration check on aligned dimensions
        alteration_penalty = 0.0
        try:
            img_up_resized = cv2.resize(img_upload, (img_ref.shape[1], img_ref.shape[0]))
            diff = cv2.absdiff(img_ref, img_up_resized)
            gray_diff = cv2.cvtColor(diff, cv2.COLOR_BGR2GRAY)
            _, thresh = cv2.threshold(gray_diff, 35, 255, cv2.THRESH_BINARY)
            alteration_ratio = cv2.countNonZero(thresh) / float(img_ref.shape[0] * img_ref.shape[1])
            if alteration_ratio > 0.02:
                alteration_penalty = min(0.25, alteration_ratio * 0.5)
        except Exception as ae:
            logger.error(f"Failed to calculate alteration difference: {ae}")

        tamper_penalty = 0.3 if tamper_detected else 0.0
        authenticity_score = (
            (adjusted_color_similarity * 0.30)
            + (feature_match_score * 0.50)
            + ((1.0 - tamper_penalty) * 0.20)
        )

        if is_wrong_image:
            authenticity_score = min(0.35, authenticity_score)

        # Bonus if real OCR matched medicine name/strength
        if medicine_profile and ocr_text:
            med_name = (medicine_profile.get("name") or "").split()[0].lower()
            if med_name and med_name in ocr_text.lower():
                authenticity_score = min(1.0, authenticity_score + 0.08)

        authenticity_score = max(0.01, authenticity_score - alteration_penalty)
        confidence_score = round(authenticity_score * 100.0, 1)

        return {
            "reference_available": True,
            "reference_source": reference_source,
            "color_similarity": round(color_similarity * 100.0, 1),
            "feature_match_score": round(feature_match_score * 100.0, 1),
            "good_keypoints_matched": good_matches_count,
            "tamper_detected": tamper_detected,
            "tamper_details": tamper_details,
            "extracted_label_data": extracted_fields,
            "confidence_score": confidence_score,
            "verdict": "Authentic" if confidence_score >= 65.0 and not tamper_detected else "High Risk / Counterfeit",
        }
