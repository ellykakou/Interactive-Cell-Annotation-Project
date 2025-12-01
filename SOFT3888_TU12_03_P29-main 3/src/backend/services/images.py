import os
import uuid
import openslide
import io
from werkzeug.utils import secure_filename
from database import db
from database.models import Image, Patch
from flask import current_app
from PIL import Image as PILImage
from services import patches as patch_service


def upload_image(file, patch_amt: int | None):

    if patch_amt is None or patch_amt <= 0:
        raise ValueError("Invalid patch amount")

    try:
        image_record = process_and_save_image(file, patch_amt)
        
        #Generating patches and storing
        patch_service.generate_patches(image_record,patch_amt) 
    
    except Exception:
        # Let the route decide HTTP response; keep logs here
        current_app.logger.exception("Failed to upload image and generate patches")
        raise

    return image_record


def validate_file(file) -> bool:

    if not file:
        return False  # no file provided

    filename = file.filename
    if not filename:
        return False  # file has no name

    allowed_extension = {'svs', 'jpg', 'jpeg', 'png', 'tiff'}
    if not ('.' in filename and filename.rsplit('.', 1)[1].lower() in allowed_extension):
        return False  # only allow specific extensions

    file.seek(0, os.SEEK_END)
    file_size = file.tell()
    file.seek(0)

    max_size = current_app.config.get("MAX_CONTENT_LENGTH", 500 * 1024 * 1024)
    if file_size > max_size:
        return False
    
    return True

def upload_conversion(original_path: str) -> PILImage.Image:
    ext = original_path.rsplit(".", 1)[-1].lower() if "." in original_path else ""
    try:
        if ext == "svs":
            slide = openslide.OpenSlide(original_path)
            try:
                # Use the lowest-resolution level for thumbnail (for patches we use original anyways. Converted is just for thumbnail)
                lowest_level = slide.level_count - 1
                level_dims = slide.level_dimensions[lowest_level]
                region = slide.read_region((0, 0), lowest_level, level_dims)
                img = region.convert("RGB")
            finally:
                slide.close()
            return img

        # Non-SVS via Pillow
        return PILImage.open(original_path).convert("RGB")

    except Exception as e:
        raise RuntimeError(f"Failed to open/convert {ext or 'image'} to RGB: {e}")

def export_conversion(png_image: PILImage.Image, target_format: str) -> PILImage.Image:
    target_format = target_format.lower()
    if target_format not in {"jpeg", "jpg", "tiff"}:
        raise ValueError("target_format must be one of: 'jpeg', 'jpg', 'tiff'")

    try:
        # Save to in-memory file first
        output = io.BytesIO()
        save_format = "JPEG" if target_format in {"jpeg", "jpg"} else "TIFF"
        png_image.save(output, format=save_format)
        output.seek(0)

        # Reload as PIL Image and return
        converted_img = PILImage.open(output)
        return converted_img

    except Exception as e:
        raise RuntimeError(f"Failed to export PNG to {target_format}: {e}")
    
def process_and_save_image(file, num_patches):
    """
    Validates an uploaded file, saves the original to storage, converts it to
    PNG format using helper functions, and saves the converted file.
    """
    if not validate_file(file):
        raise ValueError("Invalid file provided.")

    uid = str(uuid.uuid4())
    original_filename = secure_filename(file.filename)
    original_file_type = original_filename.rsplit('.', 1)[1].lower()

    original_upload_folder = current_app.config.get('UPLOAD_FOLDER', 'storage/images/original')
    converted_upload_folder = current_app.config.get('CONVERTED_FOLDER', 'storage/images/converted')
    os.makedirs(original_upload_folder, exist_ok=True)
    os.makedirs(converted_upload_folder, exist_ok=True)

    original_path = os.path.join(original_upload_folder, f"{uid}_{original_filename}")
    converted_path = os.path.join(converted_upload_folder, f"{uid}.png")

    try:
        # Save the original file
        file.save(original_path)

        # Convert saved original to PNG (returns PIL Image)
        pil_image = upload_conversion(original_path)
        pil_image.save(converted_path, "PNG")

        # Create and commit a new database record with both paths
        image = Image(
            uid=uid,
            original_filename=original_filename,
            file_type=original_file_type,
            file_size_bytes=os.path.getsize(original_path),
            original_path=original_path,
            converted_path=converted_path,
            total_patches=num_patches
        )
        db.session.add(image)
        db.session.commit()

        return image.to_dict()

    except Exception as e:
        db.session.rollback()
        if os.path.exists(original_path):
            os.remove(original_path)
        if os.path.exists(converted_path):
            os.remove(converted_path)
        raise RuntimeError(f"Failed to process and save image: {e}")

# Get the annotation history for all the images
def get_annotation_history():
    images = Image.query.all()
    history = []
    
    for image in images:
        history.append({
            'uid': image.uid,
            'filename': image.original_filename,
            'last_modified': image.last_modified.isoformat() if image.last_modified else None,
            'size_mb': round(image.file_size_bytes / 1024 / 1024, 2) if image.file_size_bytes else 0,
            'num_patches': image.patches.count()
        })
    return history


#Get a single image using its image_id
def get_image(image_uid):

    # Retrieve the Image object from the database
    image = Image.query.get(image_uid)
    if not image:
        return None

    return image.to_dict()

# Delete image
def delete_image(image_uid): 

    image = Image.query.get(image_uid) ##gets the image from db
    if not image:
        return False ## image not found

    ##get the file paths from db so we can delete them from disc
    file_paths = [image.original_path, image.converted_path]

    for path in file_paths:
        if path and os.path.exists(path):
            try:
                os.remove(path)
            except Exception as e:
                print(f"Failed to delete file {path}: {e}")

    db.session.delete(image)
    db.session.commit()


    return True