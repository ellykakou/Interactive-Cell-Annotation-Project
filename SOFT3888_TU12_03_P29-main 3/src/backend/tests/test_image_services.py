# test_images.py
import os
import io
import tempfile
import shutil
import uuid
from unittest.mock import Mock, patch, MagicMock
import pytest
from PIL import Image as PILImage
from werkzeug.datastructures import FileStorage
from flask import Flask

# Assuming your app structure - adjust imports as needed
from services.images import (
    upload_image, validate_file, upload_conversion, export_conversion,
    process_and_save_image, delete_image, get_annotation_history, get_image
)
from database.models import Image, Patch
from database import db


class TestImageService:

    @pytest.fixture
    def app_context(self):
        """Provide a real Flask app context for testing"""
        app = Flask(__name__)
        # set config values needed by your functions
        app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024
        app.config['UPLOAD_FOLDER'] = 'test_storage/original'
        app.config['CONVERTED_FOLDER'] = 'test_storage/converted'
        with app.app_context():
            yield app

    @pytest.fixture
    def temp_dir(self):
        """Temporary directory for files"""
        temp_dir = tempfile.mkdtemp()
        yield temp_dir
        shutil.rmtree(temp_dir, ignore_errors=True)

    @pytest.fixture
    def sample_image_file(self):
        """Create a sample PNG image file"""
        img = PILImage.new('RGB', (100, 100), color='red')
        img_bytes = io.BytesIO()
        img.save(img_bytes, format='PNG')
        img_bytes.seek(0)
        return FileStorage(stream=img_bytes, filename='test_image.png', content_type='image/png')

    @pytest.fixture
    def sample_svs_file(self):
        """Mock SVS file"""
        img_bytes = io.BytesIO(b'mock svs content')
        return FileStorage(stream=img_bytes, filename='test_slide.svs', content_type='application/octet-stream')

    def test_validate_file_valid_image(self, app_context, sample_image_file):
        result = validate_file(sample_image_file)
        assert result is True

    def test_validate_file_no_file(self, app_context):
        result = validate_file(None)
        assert result is False

    def test_validate_file_no_filename(self, app_context):
        """Test file validation with no filename"""
        mock_file = Mock()
        mock_file.filename = None
        result = validate_file(mock_file)
        assert result is False

    def test_validate_file_empty_filename(self, app_context):
        """Test file validation with empty filename"""
        mock_file = Mock()
        mock_file.filename = ""
        result = validate_file(mock_file)
        assert result is False

    def test_validate_file_no_extension(self, app_context):
        """Test file validation with no file extension"""
        mock_file = Mock()
        mock_file.filename = "noextension"
        result = validate_file(mock_file)
        assert result is False

    def test_validate_file_invalid_extension(self, app_context):
        file = FileStorage(stream=io.BytesIO(b'test'), filename='bad.txt', content_type='text/plain')
        result = validate_file(file)
        assert result is False

    def test_validate_file_too_large(self, app_context):
        """Test file validation with file too large"""
        # Create a mock file that reports large size
        mock_file = Mock()
        mock_file.filename = 'test.png'
        mock_file.tell.return_value = 600 * 1024 * 1024  # 600MB > 500MB limit

        result = validate_file(mock_file)
        assert result is False

    def test_validate_file_valid_extensions(self, app_context):
        """Test all valid file extensions"""
        valid_extensions = ['svs', 'jpg', 'jpeg', 'png']

        for ext in valid_extensions:
            mock_file = Mock()
            mock_file.filename = f'test.{ext}'
            mock_file.tell.return_value = 1024  # Small file

            result = validate_file(mock_file)
            assert result is True, f"Extension {ext} should be valid"

    @patch('services.images.PILImage.open')
    def test_upload_conversion_regular_image(self, mock_pil_open, temp_dir):
        """Test conversion of regular image formats"""
        # Setup mock
        mock_img = Mock()
        mock_img.convert.return_value = mock_img
        mock_pil_open.return_value = mock_img

        test_path = os.path.join(temp_dir, 'test.jpg')

        result = upload_conversion(test_path)

        mock_pil_open.assert_called_once_with(test_path)
        mock_img.convert.assert_called_once_with('RGB')
        assert result == mock_img

    @patch('services.images.openslide.OpenSlide')
    def test_upload_conversion_svs_file(self, mock_openslide, temp_dir):
        """Test conversion of SVS files"""
        # Setup mock OpenSlide
        mock_slide = Mock()
        mock_slide.level_count = 3
        mock_slide.level_dimensions = [(1000, 1000), (500, 500), (250, 250)]
        mock_region = Mock()
        mock_converted = Mock()
        mock_region.convert.return_value = mock_converted
        mock_slide.read_region.return_value = mock_region
        mock_openslide.return_value = mock_slide

        test_path = os.path.join(temp_dir, 'test.svs')

        result = upload_conversion(test_path)

        mock_openslide.assert_called_once_with(test_path)
        mock_slide.read_region.assert_called_once_with((0, 0), 2, (250, 250))
        mock_region.convert.assert_called_once_with('RGB')
        mock_slide.close.assert_called_once()
        assert result == mock_converted

    @patch('services.images.PILImage.open')
    def test_upload_conversion_exception(self, mock_pil_open, temp_dir):
        """Test upload_conversion with exception"""
        mock_pil_open.side_effect = Exception("Failed to open image")

        test_path = os.path.join(temp_dir, 'test.jpg')

        with pytest.raises(RuntimeError, match="Failed to open/convert"):
            upload_conversion(test_path)

    @patch('services.images.openslide.OpenSlide')
    def test_upload_conversion_svs_exception(self, mock_openslide, temp_dir):
        """Test upload_conversion SVS with exception"""
        mock_openslide.side_effect = Exception("Failed to open SVS")

        test_path = os.path.join(temp_dir, 'test.svs')

        with pytest.raises(RuntimeError, match="Failed to open/convert"):
            upload_conversion(test_path)

    def test_upload_conversion_no_extension(self, temp_dir):
        """Test upload_conversion with no file extension"""
        test_path = os.path.join(temp_dir, 'noextension')

        with patch('services.images.PILImage.open') as mock_pil_open:
            mock_img = Mock()
            mock_img.convert.return_value = mock_img
            mock_pil_open.return_value = mock_img

            result = upload_conversion(test_path)

            mock_pil_open.assert_called_once_with(test_path)
            assert result == mock_img

    def test_export_conversion_to_jpeg(self):
        """Test export conversion to JPEG"""
        test_img = PILImage.new('RGB', (50, 50), color='blue')

        converted_img = export_conversion(test_img, 'jpeg')

        assert isinstance(converted_img, PILImage.Image)
        assert converted_img.mode == 'RGB'

    def test_export_conversion_to_jpg(self):
        """Test export conversion to JPG"""
        test_img = PILImage.new('RGB', (50, 50), color='green')

        converted_img = export_conversion(test_img, 'jpg')

        assert isinstance(converted_img, PILImage.Image)

    def test_export_conversion_to_tiff(self):
        """Test export conversion to TIFF"""
        test_img = PILImage.new('RGB', (50, 50), color='red')

        converted_img = export_conversion(test_img, 'tiff')

        assert isinstance(converted_img, PILImage.Image)

    def test_export_conversion_invalid_format(self):
        """Test export conversion with invalid format"""
        test_img = PILImage.new('RGB', (50, 50), color='blue')

        with pytest.raises(ValueError, match="target_format must be one of"):
            export_conversion(test_img, 'gif')

    def test_export_conversion_exception(self):
        """Test export conversion with exception during save"""
        test_img = Mock()
        test_img.save.side_effect = Exception("Save failed")

        with pytest.raises(RuntimeError, match="Failed to export PNG to"):
            export_conversion(test_img, 'jpeg')

    @patch('services.images.db.session')
    @patch('services.images.os.makedirs')
    @patch('services.images.uuid.uuid4')
    def test_process_and_save_image_success(self, mock_uuid, mock_makedirs, mock_db_session, app_context, sample_image_file):
        """Test successful image processing and saving"""
        test_uid = 'test-uuid-123'
        mock_uuid.return_value = Mock()
        mock_uuid.return_value.__str__ = Mock(return_value=test_uid)

        mock_image_record = Mock()
        mock_image_record.to_dict.return_value = {'uid': test_uid, 'filename': 'test_image.png'}

        with patch('services.images.validate_file', return_value=True), \
            patch('services.images.upload_conversion') as mock_conversion, \
            patch('services.images.Image') as mock_image_class, \
            patch.object(sample_image_file, 'save') as mock_save, \
            patch('services.images.os.path.getsize', return_value=1024):

            mock_pil_img = Mock()
            mock_pil_img.save = Mock()
            mock_conversion.return_value = mock_pil_img
            mock_image_class.return_value = mock_image_record

            result = process_and_save_image(sample_image_file, 10)

            assert result['uid'] == test_uid
            mock_save.assert_called_once()
            mock_db_session.add.assert_called_once()
            mock_db_session.commit.assert_called_once()

    @patch('services.images.db.session')
    def test_process_and_save_image_invalid_file(self, mock_db_session, app_context):
        """Test process_and_save_image with invalid file"""
        invalid_file = Mock()

        with patch('services.images.validate_file', return_value=False):
            with pytest.raises(ValueError, match="Invalid file provided"):
                process_and_save_image(invalid_file, 10)

    @patch('services.images.db.session')
    @patch('services.images.os.makedirs')
    @patch('services.images.uuid.uuid4')
    @patch('services.images.os.remove')
    @patch('services.images.os.path.exists')
    def test_process_and_save_image_exception_rollback(self, mock_exists, mock_remove, mock_uuid, mock_makedirs, mock_db_session, app_context, sample_image_file):
        """Test process_and_save_image with exception and file cleanup"""
        test_uid = 'test-uuid-123'
        mock_uuid.return_value = Mock()
        mock_uuid.return_value.__str__ = Mock(return_value=test_uid)
        mock_exists.return_value = True

        with patch('services.images.validate_file', return_value=True), \
            patch.object(sample_image_file, 'save', side_effect=Exception("Save failed")):

            with pytest.raises(RuntimeError, match="Failed to process and save image"):
                process_and_save_image(sample_image_file, 10)

            mock_db_session.rollback.assert_called_once()
            assert mock_remove.call_count == 2  # Should remove both original and converted files

    @patch('services.images.db.session')
    @patch('services.images.Image')
    @patch('services.images.os.path.exists')
    @patch('services.images.os.remove')
    def test_delete_image_success(self, mock_remove, mock_exists, mock_image_class, mock_db_session):
        """Test successful image deletion"""
        # Setup mock image
        mock_image = Mock()
        mock_image.original_path = '/path/to/original.jpg'
        mock_image.converted_path = '/path/to/converted.png'
        mock_image_class.query.get.return_value = mock_image
        mock_exists.return_value = True

        result = delete_image('test-uid')

        assert result is True
        assert mock_remove.call_count == 2
        mock_db_session.delete.assert_called_once_with(mock_image)
        mock_db_session.commit.assert_called_once()

    @patch('services.images.Image')
    def test_delete_image_not_found(self, mock_image_class):
        """Test delete_image when image not found"""
        mock_image_class.query.get.return_value = None

        result = delete_image('nonexistent-uid')

        assert result is False

    @patch('services.images.db.session')
    @patch('services.images.Image')
    @patch('services.images.os.path.exists')
    @patch('services.images.os.remove')
    def test_delete_image_file_not_exist(self, mock_remove, mock_exists, mock_image_class, mock_db_session):
        """Test delete_image when files don't exist"""
        mock_image = Mock()
        mock_image.original_path = '/path/to/original.jpg'
        mock_image.converted_path = '/path/to/converted.png'
        mock_image_class.query.get.return_value = mock_image
        mock_exists.return_value = False

        result = delete_image('test-uid')

        assert result is True
        mock_remove.assert_not_called()
        mock_db_session.delete.assert_called_once()

    @patch('services.images.db.session')
    @patch('services.images.Image')
    @patch('services.images.os.path.exists')
    @patch('services.images.os.remove')
    @patch('builtins.print')
    def test_delete_image_remove_exception(self, mock_print, mock_remove, mock_exists, mock_image_class, mock_db_session):
        """Test delete_image when file removal fails"""
        mock_image = Mock()
        mock_image.original_path = '/path/to/original.jpg'
        mock_image.converted_path = '/path/to/converted.png'
        mock_image_class.query.get.return_value = mock_image
        mock_exists.return_value = True
        mock_remove.side_effect = Exception("Permission denied")

        result = delete_image('test-uid')

        assert result is True
        assert mock_remove.call_count == 2
        mock_print.assert_called()  # Should print error messages
        mock_db_session.delete.assert_called_once()

    @patch('services.images.Image')
    def test_get_annotation_history(self, mock_image_class):
        """Test getting annotation history"""
        # Setup mock images
        mock_image1 = Mock()
        mock_image1.uid = 'uid1'
        mock_image1.original_filename = 'image1.jpg'
        mock_image1.last_modified = None
        mock_image1.file_size_bytes = 1048576  # 1MB
        mock_image1.patches.count.return_value = 5

        mock_image2 = Mock()
        mock_image2.uid = 'uid2'
        mock_image2.original_filename = 'image2.png'
        mock_image2.last_modified = None
        mock_image2.file_size_bytes = 2097152  # 2MB
        mock_image2.patches.count.return_value = 10

        mock_image_class.query.all.return_value = [mock_image1, mock_image2]

        result = get_annotation_history()

        assert len(result) == 2
        assert result[0]['uid'] == 'uid1'
        assert result[0]['size_mb'] == 1.0
        assert result[0]['num_patches'] == 5
        assert result[1]['uid'] == 'uid2'
        assert result[1]['size_mb'] == 2.0
        assert result[1]['num_patches'] == 10

    @patch('services.images.Image')
    def test_get_annotation_history_with_datetime(self, mock_image_class):
        """Test getting annotation history with datetime"""
        from datetime import datetime

        mock_image = Mock()
        mock_image.uid = 'uid1'
        mock_image.original_filename = 'image1.jpg'
        mock_image.last_modified = datetime(2023, 1, 1, 12, 0, 0)
        mock_image.file_size_bytes = None
        mock_image.patches.count.return_value = 3

        mock_image_class.query.all.return_value = [mock_image]

        result = get_annotation_history()

        assert len(result) == 1
        assert result[0]['last_modified'] == '2023-01-01T12:00:00'
        assert result[0]['size_mb'] == 0

    @patch('services.images.Image')
    def test_get_image_success(self, mock_image_class):
        """Test successful image retrieval"""
        mock_image = Mock()
        mock_image.to_dict.return_value = {'uid': 'test-uid', 'filename': 'test.jpg'}
        mock_image_class.query.get.return_value = mock_image

        result = get_image('test-uid')

        assert result == {'uid': 'test-uid', 'filename': 'test.jpg'}

    @patch('services.images.Image')
    def test_get_image_not_found(self, mock_image_class):
        """Test image retrieval when not found"""
        mock_image_class.query.get.return_value = None

        result = get_image('nonexistent-uid')

        assert result is None

    @patch('services.images.patch_service.generate_patches')
    @patch('services.images.process_and_save_image')
    def test_upload_image_success(self, mock_process, mock_generate_patches, app_context):
        """Test successful image upload"""
        mock_image_record = {'uid': 'test-uid'}
        mock_process.return_value = mock_image_record

        result = upload_image(Mock(), 10)

        assert result == mock_image_record
        mock_process.assert_called_once()
        mock_generate_patches.assert_called_once_with(mock_image_record, 10)

    def test_upload_image_invalid_patch_amount(self, app_context):
        """Test upload_image with invalid patch amount"""
        with pytest.raises(ValueError, match="Invalid patch amount"):
            upload_image(Mock(), 0)

        with pytest.raises(ValueError, match="Invalid patch amount"):
            upload_image(Mock(), -1)

        with pytest.raises(ValueError, match="Invalid patch amount"):
            upload_image(Mock(), None)

    @patch('services.images.patch_service.generate_patches')
    @patch('services.images.process_and_save_image')
    def test_upload_image_exception_handling(self, mock_process, mock_generate_patches, app_context):
        """Test upload_image exception handling"""
        mock_process.side_effect = Exception("Processing failed")

        with patch.object(app_context, 'logger', create=True) as mock_logger:
            mock_logger.exception = Mock()

            with pytest.raises(Exception):
                upload_image(Mock(), 10)

            mock_logger.exception.assert_called_once()

    @patch('services.images.patch_service.generate_patches')
    @patch('services.images.process_and_save_image')
    def test_upload_image_patch_generation_exception(self, mock_process, mock_generate_patches, app_context):
        """Test upload_image when patch generation fails"""
        mock_image_record = {'uid': 'test-uid'}
        mock_process.return_value = mock_image_record
        mock_generate_patches.side_effect = Exception("Patch generation failed")

        with patch.object(app_context, 'logger', create=True) as mock_logger:
            mock_logger.exception = Mock()

            with pytest.raises(Exception):
                upload_image(Mock(), 10)

            mock_logger.exception.assert_called_once()
