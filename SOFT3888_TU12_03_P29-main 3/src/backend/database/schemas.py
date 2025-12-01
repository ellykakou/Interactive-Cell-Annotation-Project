from flask_marshmallow import Marshmallow
from marshmallow import fields, validate
from database.models import Image, MaskCategory, Patch

marsh = Marshmallow()

class MaskCategorySchema(marsh.SQLAlchemyAutoSchema):
    class Meta:
        model = MaskCategory
        include_fk = True
        load_instance = True

class PatchSchema(marsh.SQLAlchemyAutoSchema):
    class Meta:
        model = Patch
        include_fk = True
        load_instance = True

class ImageSchema(marsh.SQLAlchemyAutoSchema):
    patches = fields.Nested(PatchSchema, many=True)

    class Meta:
        model = Image
        include_relationships = True
        load_instance = True

# Init schemas
image_schema = ImageSchema()
images_schema = ImageSchema(many=True)
mask_summary_schema = MaskCategorySchema()
mask_summaries_schema = MaskCategorySchema(many=True)
patch_schema = PatchSchema()
patches_schema = PatchSchema(many=True)
