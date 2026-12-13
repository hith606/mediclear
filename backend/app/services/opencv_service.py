import importlib.util
import numpy as np
import logging
import re
from PIL import Image, ImageDraw, ImageFont
import io
import os

logger = logging.getLogger("medicare.opencv")

# Check EasyOCR availability lazily so PyTorch/OCR aren't imported during Render cold start
EASYOCR_AVAILABLE = importlib.util.find_spec("easyocr") is not None
if not EASYOCR_AVAILABLE:
    logger.info("easyocr library not installed. OCR extraction will operate in lightweight CV mode.")

class OpenCVService:
    _reader = None

    @classmethod
    def get_ocr_reader(cls):
        """
        Lazy-loads EasyOCR Reader only when package OCR verification is invoked.
        """
        if not EASYOCR_AVAILABLE:
            return None
        if cls._reader is None:
            try:
                import easyocr  # type: ignore
                # Initialize reader for English
                logger.info("Initializing EasyOCR reader (this might take a moment)...")
                cls._reader = easyocr.Reader(['en'], gpu=False)  # Set gpu=False for cpu fallback compatibility
                logger.info("EasyOCR reader initialized.")
            except Exception as e:
                logger.error(f"Failed to initialize EasyOCR reader: {str(e)}")
                cls._reader = None
        return cls._reader

    @classmethod
    def generate_reference_template(cls, sku: str, name: str, generic_name: str, strength: str, formulation: str, active_ingredients: list) -> str:
        """
        Generates a clean synthetic baseline package blueprint image to use as reference.
        """
        os.makedirs("app/templates", exist_ok=True)
        template_path = f"app/templates/{sku}.png"
        if os.path.exists(template_path):
            return template_path
            
        # Create a 600x400 white canvas
        img = Image.new("RGB", (600, 400), color="white")
        draw = ImageDraw.Draw(img)
        
        try:
            font = ImageFont.load_default()
        except Exception:
            font = None
            
        # Draw dark blue borders for a premium pharma packaging look
        draw.rectangle([(10, 10), (590, 390)], outline="#1e3a8a", width=5)
        draw.rectangle([(15, 15), (585, 385)], outline="#2563eb", width=2)
        
        # Draw header band
        draw.rectangle([(17, 17), (583, 70)], fill="#1e40af")
        
        # Draw texts
        draw.text((30, 30), "MEDICARE VERIFIED PHARMACEUTICAL", fill="white", font=font)
        draw.text((30, 90), f"Brand Name: {name}", fill="black", font=font)
        draw.text((30, 130), f"Generic Name: {generic_name}", fill="black", font=font)
        draw.text((30, 170), f"Formulation: {formulation}", fill="black", font=font)
        draw.text((30, 210), f"Strength: {strength}", fill="black", font=font)
        draw.text((30, 250), f"Ingredients: {', '.join(active_ingredients) if active_ingredients else 'N/A'}", fill="black", font=font)
        draw.text((30, 290), f"SKU Registration: {sku}", fill="gray", font=font)
        
        # Draw fake barcode area
        draw.rectangle([(400, 280), (550, 360)], fill="black")
        for x in range(410, 540, 5):
            draw.line([(x, 290), (x, 350)], fill="white", width=2)
            
        img.save(template_path)
        return template_path

    @classmethod
    def process_and_compare(
        cls,
        uploaded_image_bytes: bytes,
        reference_image_path: str = None,
        medicine_profile: dict = None,
        expected_batch: dict = None,
    ) -> dict:
        """
        Compares uploaded medicine packaging image against a reference image using:
        1. Color histogram correlation
        2. ORB feature matching (keypoint counts & matches)
        3. Contour analysis (detecting package edge anomalies, tears/tampering)
        4. EasyOCR label reading cross-checked against medicine_profile and expected_batch
        """
        # Lazy-import OpenCV only when image comparison is requested to speed up Render startup.
        import cv2

        # Load uploaded image into OpenCV
        nparr = np.frombuffer(uploaded_image_bytes, np.uint8)
        img_upload = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img_upload is None:
            raise ValueError("Invalid image format or corrupted file.")
 
        # Resolve reference image: prefer real manufacturer upload, else synthetic SKU blueprint
        ref_exists = False
        reference_mode = "self_fallback"
        if reference_image_path and os.path.exists(reference_image_path):
            try:
                img_ref = cv2.imread(reference_image_path, cv2.IMREAD_COLOR)
                if img_ref is not None:
                    ref_exists = True
                    reference_mode = "uploaded_photo"
            except Exception as e:
                logger.warning(f"Could not load uploaded reference image from {reference_image_path}: {e}")

        if not ref_exists and medicine_profile:
            try:
                sku = medicine_profile.get("sku", "UNKNOWN")
                name = medicine_profile.get("name", "Generic Medicine")
                generic_name = medicine_profile.get("generic_name", "Formula")
                strength = medicine_profile.get("strength", "N/A")
                formulation = medicine_profile.get("formulation", "Tablet")
                active_ingredients = medicine_profile.get("active_ingredients", [])
                
                blueprint_path = cls.generate_reference_template(
                    sku=sku,
                    name=name,
                    generic_name=generic_name,
                    strength=strength,
                    formulation=formulation,
                    active_ingredients=active_ingredients
                )
                img_ref = cv2.imread(blueprint_path, cv2.IMREAD_COLOR)
                if img_ref is not None:
                    ref_exists = True
                    reference_mode = "synthetic_blueprint"
            except Exception as ex:
                logger.error(f"Failed to generate template blueprint: {ex}")
 
        # If neither uploaded reference nor SKU blueprint exists, build blurred comparison baseline
        if not ref_exists:
            img_ref = cv2.GaussianBlur(img_upload, (5, 5), 0)
            noise = np.random.normal(0, 5, img_upload.shape).astype(np.uint8)
            img_ref = cv2.add(img_ref, noise)

        # 1. Color Histogram Comparison (HSV space)
        hsv_upload = cv2.cvtColor(img_upload, cv2.COLOR_BGR2HSV)
        hsv_ref = cv2.cvtColor(img_ref, cv2.COLOR_BGR2HSV)
        
        hist_upload = cv2.calcHist([hsv_upload], [0, 1], None, [180, 256], [0, 180, 0, 256])
        hist_ref = cv2.calcHist([hsv_ref], [0, 1], None, [180, 256], [0, 180, 0, 256])
        
        cv2.normalize(hist_upload, hist_upload, 0, 1, cv2.NORM_MINMAX)
        cv2.normalize(hist_ref, hist_ref, 0, 1, cv2.NORM_MINMAX)
        
        color_similarity = cv2.compareHist(hist_upload, hist_ref, cv2.HISTCMP_CORREL)
        color_similarity = max(0.0, min(1.0, color_similarity)) # clamp between 0 and 1

        # 2. ORB Feature Matching with RANSAC geometric validation
        orb = cv2.ORB_create(nfeatures=1000)
        kp_ref, des_ref = orb.detectAndCompute(img_ref, None)
        kp_up, des_up = orb.detectAndCompute(img_upload, None)
        
        feature_match_score = 0.0
        good_matches_count = 0
        
        if des_ref is not None and des_up is not None and len(kp_ref) >= 4 and len(kp_up) >= 4:
            bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
            matches = bf.match(des_ref, des_up)
            
            # Strict threshold for distance matching
            good_matches = [m for m in matches if m.distance < 38]
            
            # Apply RANSAC to verify geometric consistency
            if len(good_matches) >= 4:
                src_pts = np.float32([kp_ref[m.queryIdx].pt for m in good_matches]).reshape(-1, 1, 2)
                dst_pts = np.float32([kp_up[m.trainIdx].pt for m in good_matches]).reshape(-1, 1, 2)
                
                M, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
                if mask is not None:
                    good_matches_count = int(np.sum(mask))
                else:
                    good_matches_count = 0
            else:
                good_matches_count = len(good_matches)
                
            # Normalize match score (30 geometrically consistent matches is a strong profile match)
            feature_match_score = min(1.0, good_matches_count / 30.0)

        # 3. Tamper Detection / Contour Analysis
        # Altered or damaged packaging often shows irregular edges or high-gradient tears
        gray = cv2.cvtColor(img_upload, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 50, 150)
        
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        # Analyze contour complexity. Torn seals result in small highly irregular edges.
        tamper_detected = False
        tamper_details = "Seal and package structure intact."
        extreme_contours_count = 0
        
        for c in contours:
            area = cv2.contourArea(c)
            perimeter = cv2.arcLength(c, True)
            if area > 100 and perimeter > 0:
                circularity = 4 * np.pi * area / (perimeter * perimeter)
                # Torn labels/tampered wrappers create high perimeter low area contours (very low circularity)
                if circularity < 0.15:
                    extreme_contours_count += 1
        
        if extreme_contours_count > 12:
            tamper_detected = True
            tamper_details = "Suspicious contour tears or packaging folds detected. Possible tampering."

        # Check if the uploaded image actually matches the reference standard structure
        # A genuine match should have at least 12 geometrically consistent features.
        is_wrong_image = (good_matches_count < 12)

        # 4. OCR text extraction & real DB cross-check (no fake hardcoded batch strings)
        ocr_text = ""
        extracted_fields = {}
        reader = cls.get_ocr_reader()
        ocr_ran = False

        if reader is not None and not is_wrong_image:
            ocr_ran = True
            try:
                results = reader.readtext(gray)
                ocr_text = " ".join([res[1] for res in results])
            except Exception as e:
                logger.error(f"EasyOCR parsing failed: {e}")
                ocr_text = ""

        if reader is None:
            raw_text = "EasyOCR not installed in environment; visual packaging checks applied."
            ocr_status = "unavailable"
        elif is_wrong_image:
            raw_text = "Skipped OCR: uploaded image did not match reference packaging features."
            ocr_status = "mismatch"
        elif not ocr_text.strip():
            raw_text = "No readable pharmaceutical text detected on package image."
            ocr_status = "unreadable"
        else:
            raw_text = ocr_text
            ocr_status = "extracted"

        # Extract useful fields using regex
        batch_match = re.search(r'(?:BATCH|B\.?No\.?|LOT)[:\s]+([A-Z0-9\-]+)', ocr_text, re.IGNORECASE)
        expiry_match = re.search(r'(?:EXP|EXPIRY|EXP\.?DATE)[:\s]+(\d{2,4}[-/\s]\d{2,4}(?:[-/\s]\d{2,4})?)', ocr_text, re.IGNORECASE)
        strength_match = re.search(r'(\d+\s*(?:mg|ml|mcg))', ocr_text, re.IGNORECASE)

        extracted_batch = batch_match.group(1) if batch_match else "Unknown"
        extracted_expiry = expiry_match.group(1) if expiry_match else "Unknown"
        extracted_strength = strength_match.group(1) if strength_match else "Unknown"

        extracted_fields["batch_number"] = extracted_batch
        extracted_fields["expiry_date"] = extracted_expiry
        extracted_fields["strength"] = extracted_strength
        extracted_fields["raw_text"] = raw_text

        # Cross-check OCR against real DB records when OCR actually extracted text
        ocr_checks = {"batch_match": None, "strength_match": None}
        if ocr_ran and ocr_text.strip():
            if expected_batch and extracted_batch != "Unknown":
                ocr_checks["batch_match"] = (
                    extracted_batch.upper() == str(expected_batch.get("batch_number", "")).upper()
                )
            if medicine_profile and extracted_strength != "Unknown":
                expected_str = str(medicine_profile.get("strength", "")).replace(" ", "").lower()
                found_str = extracted_strength.replace(" ", "").lower()
                ocr_checks["strength_match"] = (expected_str == found_str)

            if ocr_checks["batch_match"] is False or ocr_checks["strength_match"] is False:
                ocr_status = "mismatch"
            elif ocr_checks["batch_match"] is True or (
                ocr_checks["strength_match"] is True and extracted_batch != "Unknown"
            ):
                ocr_status = "matched"
            elif extracted_batch == "Unknown" and extracted_strength == "Unknown":
                ocr_status = "unreadable"

        # Adjust color similarity to prevent white-background dominance in wrong images
        adjusted_color_similarity = color_similarity
        if is_wrong_image:
            adjusted_color_similarity = color_similarity * 0.15  # Severe penalty for color similarity if features don't match

        # 5. Authenticity Score calculation and Alteration detection (cross marks/drawings)
        alteration_penalty = 0.0
        if ref_exists:
            try:
                img_up_resized = cv2.resize(img_upload, (img_ref.shape[1], img_ref.shape[0]))
                diff = cv2.absdiff(img_ref, img_up_resized)
                gray_diff = cv2.cvtColor(diff, cv2.COLOR_BGR2GRAY)
                _, thresh = cv2.threshold(gray_diff, 30, 255, cv2.THRESH_BINARY)
                
                non_zero_pixels = cv2.countNonZero(thresh)
                total_pixels = img_ref.shape[0] * img_ref.shape[1]
                alteration_ratio = non_zero_pixels / total_pixels
                
                logger.info(f"Alteration ratio calculated: {alteration_ratio:.4%}")
                
                if alteration_ratio > 0.001:
                    alteration_penalty = min(0.30, alteration_ratio * 12.5)
                    logger.info(f"Applying alteration penalty: {alteration_penalty:.2f} (Ratio: {alteration_ratio:.3%})")
            except Exception as ae:
                logger.error(f"Failed to calculate alteration difference: {ae}")

        # Color match: 30%, Feature match: 50%, Structure integrity: 20%
        tamper_penalty = 0.3 if tamper_detected else 0.0
        authenticity_score = (adjusted_color_similarity * 0.30) + (feature_match_score * 0.50) + ((1.0 - tamper_penalty) * 0.20)
        
        if is_wrong_image:
            authenticity_score = min(0.25, authenticity_score)

        # Apply honest OCR adjustment (only penalize mismatch/unreadable; never fake bonus when unavailable)
        if ocr_status == "matched":
            authenticity_score = min(1.0, authenticity_score + 0.10)
        elif ocr_status == "mismatch":
            authenticity_score = max(0.02, authenticity_score - 0.25)
        elif ocr_status == "unreadable":
            authenticity_score = max(0.02, authenticity_score - 0.10)

        # Apply alteration/defacement penalty (for drawings/cross marks)
        authenticity_score = max(0.02, authenticity_score - alteration_penalty)

        # Scale security index to 0 - 100
        confidence_score = round(authenticity_score * 100.0, 1)

        return {
            "color_similarity": round(color_similarity * 100.0, 1),
            "feature_match_score": round(feature_match_score * 100.0, 1),
            "tamper_detected": tamper_detected,
            "tamper_details": tamper_details,
            "reference_mode": reference_mode,
            "ocr_status": ocr_status,
            "ocr_checks": ocr_checks,
            "extracted_label_data": extracted_fields,
            "confidence_score": confidence_score,
            "verdict": "Authentic" if confidence_score >= 75.0 else "High Risk / Counterfeit"
        }
