import uuid
from database import db
from database.models import Image, MaskCategory, Patch


def create_mask(patch_uid, mask_type, color_hex="#FF0000"):
    """Create a new mask category for a patch"""
    try:
        uid = str(uuid.uuid4())
        patch = Patch.query.get(patch_uid)
        if not patch:
            return None

        existing_mask = MaskCategory.query.filter_by(
            patch_uid=patch_uid,
            mask_type=mask_type
        ).first()

        if existing_mask:
            return None  # Mask type already exists for this patch

        new_mask = MaskCategory(
            uid=uid,
            patch_uid=patch_uid,
            mask_type=mask_type,
            color_hex=color_hex,
            count=0
        )

        db.session.add(new_mask)
        db.session.commit()
        return new_mask.to_dict()
    except Exception as e:
        print(f"Failed to create mask: {e}")
        db.session.rollback()
        return None


def update_mask(mask_uid, mask_type=None, color_hex=None):
    """Update mask properties"""
    try:
        mask = MaskCategory.query.get(mask_uid)
        if not mask:
            return None

        if mask_type is not None:
            existing_mask = MaskCategory.query.filter_by(
                patch_uid=mask.patch_uid,
                mask_type=mask_type
            ).filter(MaskCategory.uid != mask_uid).first()

            if existing_mask:
                return None  # Mask type already exists for this patch

            mask.mask_type = mask_type

        if color_hex is not None:
            mask.color_hex = color_hex

        db.session.commit()
        return mask.to_dict()
    except Exception as e:
        print(f"Failed to update mask: {e}")
        db.session.rollback()
        return None


def delete_mask(mask_uid):
    """Delete a mask and all its annotations"""
    try:
        mask = MaskCategory.query.get(mask_uid)
        if not mask:
            return False

        db.session.delete(mask)
        db.session.commit()
        return True
    except Exception as e:
        print(f"Failed to delete mask: {e}")
        db.session.rollback()
        return False


def get_patch_masks_with_annotations(patch_uid):
    """Get masks for a specific patch including their annotations"""
    try:
        patch = Patch.query.get(patch_uid)
        if not patch:
            return None
        return [m.to_dict() for m in patch.mask_categories]
    except Exception as e:
        print(f"Failed to get patch masks with annotations: {e}")
        return None
