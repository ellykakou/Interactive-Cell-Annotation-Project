import os
import uuid
import math
from PIL import Image as PILImage
import openslide
from flask import current_app
from database import db
from database.models import Image, Patch


def generate_patches(image_data, num_patches):
    """Generate square-grid patches and insert DB entries for an image"""
    original_path = image_data['original_path']
    file_type = image_data['file_type'].lower()
    patch_paths = []

    output_folder = current_app.config['PATCHES_FOLDER']
    os.makedirs(output_folder, exist_ok=True)

    # Generate patch images
    if file_type == 'svs':
        patch_paths, patch_coords = generate_svs_patches(original_path, num_patches, output_folder)
    else:
        converted_path = image_data['converted_path']
        patch_paths, patch_coords = generate_png_patches(converted_path, num_patches, output_folder)

    # Insert patch records into DB
    image_obj = Image.query.get(image_data['uid'])

    for i, (path, (source_x, source_y, source_width, source_height)) in enumerate(zip(patch_paths, patch_coords)):
        patch = Patch(
            uid=str(uuid.uuid4()),
            image_uid=image_data['uid'],
            patch_number=i,
            filename=os.path.basename(path),
            file_path=path,
            source_x=source_x,
            source_y=source_y,
            source_width=source_width,
            source_height=source_height,
            patch_width=source_width,
            patch_height=source_height,
        )
        db.session.add(patch)

    image_obj.total_patches = len(patch_paths)
    db.session.commit()

    return patch_paths


def generate_svs_patches(original_path, num_patches, output_folder):
    """Return patch paths and coordinates (x, y, width, height) for SVS files"""
    slide = openslide.OpenSlide(original_path)
    slide_width, slide_height = slide.level_dimensions[0]

    grid_size = int(math.sqrt(num_patches))
    patch_width = slide_width // grid_size
    patch_height = slide_height // grid_size

    patch_paths = []
    patch_coords = []

    for row in range(grid_size):
        for col in range(grid_size):
            x = col * patch_width
            y = row * patch_height
            w = patch_width if col < grid_size - 1 else slide_width - x
            h = patch_height if row < grid_size - 1 else slide_height - y

            patch_img = slide.read_region((x, y), 0, (w, h)).convert("RGB")

            base_filename = os.path.splitext(os.path.basename(original_path))[0]
            patch_filename = f"{base_filename}_patch_r{row}_c{col}.png"
            patch_path = os.path.join(output_folder, patch_filename)

            patch_img.save(patch_path, "PNG")
            patch_paths.append(patch_path)
            patch_coords.append((x, y, w, h))

    slide.close()
    return patch_paths, patch_coords


def generate_png_patches(converted_path, num_patches, output_folder):
    """Return patch paths and coordinates (x, y, width, height) for PNG files"""
    img = PILImage.open(converted_path)
    width, height = img.size

    grid_size = int(math.sqrt(num_patches))
    patch_width = width // grid_size
    patch_height = height // grid_size

    patch_paths = []
    patch_coords = []

    for row in range(grid_size):
        for col in range(grid_size):
            left = col * patch_width
            upper = row * patch_height
            right = width if col == grid_size - 1 else (col + 1) * patch_width
            lower = height if row == grid_size - 1 else (row + 1) * patch_height

            patch = img.crop((left, upper, right, lower))

            base_filename = os.path.splitext(os.path.basename(converted_path))[0]
            patch_filename = f"{base_filename}_patch_r{row}_c{col}.png"
            patch_path = os.path.join(output_folder, patch_filename)

            patch.save(patch_path, "PNG")
            patch_paths.append(patch_path)
            patch_coords.append((left, upper, right - left, lower - upper))

    return patch_paths, patch_coords



def get_patches(image_uid):
    """Return a list of patches for an image uid with minimal fields for UI"""
    image = Image.query.get(image_uid)
    if not image:
        return []

    results = []
    for p in image.patches.order_by(Patch.patch_number.asc()).all():
        url = None
        if p.file_path:
            try:
                storage_idx = p.file_path.rfind('storage')
                if storage_idx != -1:
                    rel = p.file_path[storage_idx:]
                    url = f"/{rel}"
            except Exception:
                url = None
        results.append({
            'uid': p.uid,
            'name': f"Patch {p.patch_number}",
            'url': url,
            'patchImageUrl': f"/patches/{p.uid}/image",
            'file_path': p.file_path,
            'patch_number': p.patch_number
        })
    return results
