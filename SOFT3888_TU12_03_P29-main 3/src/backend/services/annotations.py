import uuid
from database import db
from database.models import MaskCategory, Annotation
from sqlalchemy import func


def create_annotation(mask_uid, tool_type, fabric_object):
    """Create a new annotation for a mask (by uid)"""
    try:
        mask = MaskCategory.query.get(mask_uid)
        if not mask:
            return None

        max_sequence = db.session.query(func.max(Annotation.sequence_number)).filter_by(mask_uid=mask_uid).scalar()
        next_sequence = (max_sequence or 0) + 1

        new_annotation = Annotation(
            uid=str(uuid.uuid4()),
            mask_uid=mask_uid,
            sequence_number=next_sequence,
            tool_type=tool_type,
            fabric_object=fabric_object
        )

        db.session.add(new_annotation)
        # Ensure new annotation is visible to subsequent count
        db.session.flush()
        # Set exact count
        mask.count = Annotation.query.filter_by(mask_uid=mask_uid).count()

        db.session.commit()
        return new_annotation.to_dict()
    except Exception as e:
        print(f"Failed to create annotation: {e}")
        db.session.rollback()
        return None


def delete_annotation(annotation_uid):
    """Delete an annotation and update sequence numbers"""
    try:
        annotation = Annotation.query.get(annotation_uid)
        if not annotation:
            return False

        mask_uid = annotation.mask_uid
        deleted_sequence = annotation.sequence_number

        db.session.delete(annotation)

        remaining_annotations = Annotation.query.filter(
            Annotation.mask_uid == mask_uid,
            Annotation.sequence_number > deleted_sequence
        ).all()

        for ann in remaining_annotations:
            ann.sequence_number -= 1

        # Flush before recounting
        db.session.flush()
        mask = MaskCategory.query.get(mask_uid)
        if mask:
            mask.count = Annotation.query.filter_by(mask_uid=mask_uid).count()

        db.session.commit()
        return True
    except Exception as e:
        print(f"Failed to delete annotation: {e}")
        db.session.rollback()
        return False
