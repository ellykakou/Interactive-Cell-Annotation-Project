# test_patches.py
import os
import io
import tempfile
import shutil
import uuid
from unittest.mock import patch, Mock, MagicMock
import pytest
from PIL import Image as PILImage
from flask import Flask

from services.patches import (
    generate_patches,
    generate_svs_patches,
    generate_png_patches,
    get_patches,
)
from database.models import Image, Patch


class TestPatchService:

    @pytest.fixture
    def app_context(self):
        """Provide a real Flask app context with config for patches"""
        app = Flask(__name__)
        app.config['PATCHES_FOLDER'] = 'test_storage/patches'
        os.makedirs(app.config['PATCHES_FOLDER'], exist_ok=True)
        with app.app_context():
            yield app
        shutil.rmtree('test_storage', ignore_errors=True)

    @pytest.fixture
    def sample_png(self, tmp_path):
        """Generate a simple PNG image"""
        img = PILImage.new("RGB", (100, 100), color="blue")
        path = tmp_path / "sample.png"
        img.save(path)
        return str(path)

    @pytest.fixture
    def sample_image_data(self, sample_png):
        return {
            "uid": "test-uid",
            "original_path": sample_png,
            "converted_path": sample_png,
            "file_type": "png",
        }

    @patch("services.patches.db.session")
    @patch("services.patches.Image")
    def test_generate_patches_png(
        self, mock_image_class, mock_db_session, app_context, sample_image_data
    ):
        """Test generating patches for PNG image"""
        mock_image = Mock()
        mock_image.patches = Mock()
        mock_image_class.query.get.return_value = mock_image

        result = generate_patches(sample_image_data, num_patches=4)

        assert len(result) == 4
        for path in result:
            assert path.endswith(".png")
            assert os.path.exists(path)

        mock_db_session.add.assert_called()
        mock_db_session.commit.assert_called_once()

    @patch("services.patches.openslide.OpenSlide")
    def test_generate_svs_patches(self, mock_openslide, tmp_path):
        """Test SVS patch generation"""
        mock_slide = Mock()
        mock_slide.level_dimensions = [(200, 200)]
        mock_slide.read_region.return_value = PILImage.new("RGB", (100, 100))
        mock_openslide.return_value = mock_slide

        output_dir = tmp_path / "patches"
        os.makedirs(output_dir, exist_ok=True)

        paths, coords = generate_svs_patches("fake.svs", 4, str(output_dir))

        assert len(paths) == 4
        assert all(os.path.exists(p) for p in paths)
        assert len(coords) == 4
        mock_slide.close.assert_called_once()

    def test_generate_png_patches(self, sample_png, tmp_path):
        """Test PNG patch generation"""
        output_dir = tmp_path / "patches"
        os.makedirs(output_dir, exist_ok=True)

        paths, coords = generate_png_patches(sample_png, 4, str(output_dir))

        assert len(paths) == 4
        assert len(coords) == 4
        assert all(os.path.exists(p) for p in paths)

    def test_get_patches_returns_patches(self):
        """Test get_patches returns patch metadata"""
        mock_image = Mock()
        mock_patch = Mock()
        mock_patch.uid = "patch-1"
        mock_patch.patch_number = 0
        mock_patch.file_path = "/some/storage/patch.png"
        mock_image.patches.order_by.return_value.all.return_value = [mock_patch]

        with patch("services.patches.Image") as mock_image_cls:
            mock_image_cls.query.get.return_value = mock_image

            from services.patches import get_patches
            result = get_patches("image-1")

            assert len(result) == 1
            patch_data = result[0]
            assert patch_data["uid"] == "patch-1"
            assert patch_data["file_path"] == "/some/storage/patch.png"
            assert patch_data["patch_number"] == 0

    def test_get_patches_image_not_found(self):
        """Test get_patches when image not found"""
        with patch("services.patches.Image") as mock_image_cls:
            mock_image_cls.query.get.return_value = None

            from services.patches import get_patches
            result = get_patches("missing-image")

            assert result == []

    def test_get_patches_exception(self):
        """Test get_patches when an exception occurs"""
        with patch("services.patches.Image") as mock_image_cls:
            mock_image_cls.query.get.side_effect = Exception("DB error")

            from services.patches import get_patches
            with pytest.raises(Exception, match="DB error"):
                get_patches("image-1")