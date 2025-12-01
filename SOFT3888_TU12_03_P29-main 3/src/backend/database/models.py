from datetime import datetime
from zoneinfo import ZoneInfo
from database import db
import json

class Image(db.Model):
    __tablename__ = 'images'

    # Primary Key (use uid everywhere)
    uid = db.Column(db.String(100), primary_key=True, unique=True, nullable=False, index=True)

    # File information
    original_filename = db.Column(db.String(255), nullable=False)
    file_type = db.Column(db.String(10))
    file_size_bytes = db.Column(db.Integer)

    # File paths in storage
    original_path = db.Column(db.String(500))
    converted_path = db.Column(db.String(500))

    # Image dimensions
    width = db.Column(db.Integer)
    height = db.Column(db.Integer)

    # total patches
    total_patches = db.Column(db.Integer, default=0)

    # Timestamps
    uploaded_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(ZoneInfo("Australia/Sydney")))
    last_modified = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(ZoneInfo('Australia/Sydney')), onupdate=lambda: datetime.now(ZoneInfo('Australia/Sydney')))

    # Relationships
    patches = db.relationship(
        'Patch',
        backref=db.backref('image', lazy=True),
        cascade='all, delete-orphan',
        lazy='dynamic',
        primaryjoin="Image.uid==Patch.image_uid"
    )

    def to_dict(self):
        return {
            'uid': self.uid,
            'filename': self.original_filename,
            'file_type': self.file_type,
            'size_mb': round(self.file_size_bytes / 1024 / 1024, 2) if self.file_size_bytes else 0,
            'dimensions': {'width': self.width, 'height': self.height},
            'total_patches': self.total_patches,
            'uploaded_at': self.uploaded_at.isoformat() if self.uploaded_at else None,
            'last_modified': self.last_modified.isoformat() if self.last_modified else None,
            'original_path': self.original_path,       
            'converted_path': self.converted_path      
        }


class MaskCategory(db.Model):
    __tablename__ = 'masks'

    # Primary Key
    uid = db.Column(db.String(100), primary_key=True, unique=True, nullable=False, index=True)

    # Foreign Key to Patch (masks now relate to patches, not images)
    patch_uid = db.Column(db.String(100), db.ForeignKey('patches.uid'), nullable=False, index=True)

    # Mask information
    mask_type = db.Column(db.String(100), nullable=False)
    color_hex = db.Column(db.String(7))
    count = db.Column(db.Integer, default=0)

    # Filepath to mask data
    file_path = db.Column(db.String(500))

    # Timestamp
    last_modified = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(ZoneInfo("Australia/Sydney")), onupdate=lambda: datetime.now(ZoneInfo("Australia/Sydney")))

    # Unique Constraint per patch
    __table_args__ = (db.UniqueConstraint('patch_uid', 'mask_type', name='_patch_mask_type_unique'),)

    # Relationships
    annotations = db.relationship(
        'Annotation',
        backref='mask',
        cascade='all, delete-orphan',
        lazy='dynamic',
        order_by='Annotation.sequence_number'
    )

    def to_dict(self):
        return {
            'uid': self.uid,
            'patch_uid': self.patch_uid,
            'mask_type': self.mask_type,
            'color': self.color_hex,
            'count': self.count,
            'annotations': [annotation.to_dict() for annotation in self.annotations.order_by('sequence_number')],
            'last_modified': self.last_modified.isoformat() if self.last_modified else None
        }

class Annotation(db.Model):
    __tablename__ = 'annotations'

    uid = db.Column(db.String(100), primary_key=True, unique=True, nullable=False, index=True)
    mask_uid = db.Column(db.String(100), db.ForeignKey('masks.uid'), nullable=False, index=True)

    # Annotation metadata
    sequence_number = db.Column(db.Integer, nullable=False)  # Sequential within mask
    tool_type = db.Column(db.String(50), nullable=False)  # 'freehand', 'rectangle', 'ellipse'

    # Fabric.js object data stored as JSON
    fabric_object = db.Column(db.JSON, nullable=False)

    # Timestamp
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(ZoneInfo("Australia/Sydney")))

    # Unique constraint for sequence numbers within each mask
    __table_args__ = (db.UniqueConstraint('mask_uid', 'sequence_number', name='_mask_sequence_unique'),)

    def to_dict(self):
        return {
            'uid': self.uid,
            'mask_uid': self.mask_uid,
            'sequence_number': self.sequence_number,
            'tool_type': self.tool_type,
            'fabric_object': self.fabric_object,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

class Patch(db.Model):
    __tablename__ = 'patches'

    # Primary Key
    uid = db.Column(db.String(100), primary_key=True, unique=True, nullable=False, index=True)

    # Relation to Image via uid
    image_uid = db.Column(db.String(100), db.ForeignKey('images.uid'), nullable=False, index=True)

    patch_number = db.Column(db.Integer, nullable=False)

    # File information
    filename = db.Column(db.String(255), nullable=False)
    file_path = db.Column(db.String(500))

    # Coordinates
    source_x = db.Column(db.Integer, nullable=False)
    source_y = db.Column(db.Integer, nullable=False)
    source_width = db.Column(db.Integer, nullable=False)
    source_height = db.Column(db.Integer, nullable=False)

    patch_width = db.Column(db.Integer)
    patch_height = db.Column(db.Integer)
    # Zoom level
    zoom_level = db.Column(db.Integer)
    generation_method = db.Column(db.String(50), default='grid')

    # Timestamp
    created_at = db.Column(db.DateTime(timezone=True), default=lambda: datetime.now(ZoneInfo("Australia/Sydney")))

    # Relationships
    mask_categories = db.relationship(
        'MaskCategory',
        backref='patch',
        cascade='all, delete-orphan',
        lazy='dynamic'
    )

    def to_dict(self):
        return {
            'uid': self.uid,
            'image_uid': self.image_uid,
            'patch_number': self.patch_number,
            'filename': self.filename,
            'source_coordinates': {
                'x': self.source_x,
                'y': self.source_y,
                'width': self.source_width,
                'height': self.source_height
            },
            'patch_dimensions': {
                'width': self.patch_width,
                'height': self.patch_height
            },
            'zoom_level': self.zoom_level,
            'generation_method': self.generation_method,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }
