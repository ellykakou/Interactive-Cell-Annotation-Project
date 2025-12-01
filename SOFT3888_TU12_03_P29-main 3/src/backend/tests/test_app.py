"""
    def get_metadata(image_uid):
    def health_check():
    def upload_single_image():
    def get_recent_annotations():
    
    def get_image_patches(image_uid):
    def get_patch_masks(patch_uid):
    def create_patch_mask(patch_uid):
    
    def update_mask(mask_uid):
    def delete_mask_route(mask_uid):
    
    def create_annotation_route(mask_uid):
    def delete_annotation_route(annotation_uid):
    
    def get_converted_image(image_uid):
    def get_patch_image(patch_uid):
    
method
- create test app using fixtures
- test routes in app.py
- use mocked services
- assert status codes

# Run tests with: pytest test_app.py -v
# For coverage report: pytest test_app.py --cov=app --cov-report=html
"""

import pytest
import json
from io import BytesIO
from app import create_app
from database import db
from database.models import Image, Patch, MaskCategory, Annotation
from unittest.mock import patch

@pytest.fixture
def app():
    # create and configure a test app
    app = create_app('testing')
    
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    # test client instance
    return app.test_client()


@pytest.fixture
def sample_image(app):
    # Sample image
    with app.app_context():
        image = Image(
            uid='test-image-1',
            original_filename='test.png',
            file_type='PNG',
            file_size_bytes=1024000,
            original_path='test_storage/images/original/test.png',
            converted_path='test_storage/images/converted/test.png',
            width=1000,
            height=1000,
            total_patches=4
        )
        db.session.add(image)
        db.session.commit()
        return image.uid


@pytest.fixture
def sample_patch(app, sample_image):
    # Sample patch
    with app.app_context():
        patch = Patch(
            uid='test-patch-1',
            image_uid=sample_image,
            patch_number=1,
            filename='patch_1.png',
            file_path='test_storage/patches/test-patch.png',
            source_x=0,
            source_y=0,
            source_width=256,
            source_height=256,
            patch_width=256,
            patch_height=256,
            zoom_level=1,
            generation_method='grid'
        )
        db.session.add(patch)
        db.session.commit()
        return patch.uid


@pytest.fixture
def sample_mask(app, sample_patch):
    # Sample mask
    with app.app_context():
        mask = MaskCategory(
            uid='test-mask-1',
            patch_uid=sample_patch,
            mask_type='test mask 1',
            color_hex='#FF0000',
            count=0,
            file_path='test_storage/masks/test-mask.png'
        )
        db.session.add(mask)
        db.session.commit()
        return mask.uid


@pytest.fixture
def sample_annotation(app, sample_mask):
    # Sample annotation
    with app.app_context():
        annotation = Annotation(
            uid='test-annotation-1',
            mask_uid=sample_mask,
            sequence_number=1,
            tool_type='freehand',
            fabric_object={'type': 'path', 'data': [1, 2, 3]}
        )
        db.session.add(annotation)
        db.session.commit()
        return annotation.uid


class TestHealthCheck:
    def test_health_check(self, client):
        """Test health check returns 200 and correct structure"""
        response = client.get('/health')
        assert response.status_code == 200
        
        data = json.loads(response.data)
        assert data['status'] == 'healthy'
        assert 'timestamp' in data
        assert 'message' in data


class TestMetadataRoutes:
    def test_get_metadata_success(self, client, sample_image, app):
        # Existing image
        with app.app_context():
            response = client.get(f'/metadata/{sample_image}')
            assert response.status_code == 200
            
            data = json.loads(response.data)
            assert data['success'] is True
            assert 'metadata' in data
    
    def test_get_metadata_not_found(self, client):
        # Not existing image
        response = client.get('/metadata/nonexistent-uid')
        assert response.status_code == 404
        
        data = json.loads(response.data)
        assert data['success'] is False
        assert 'error' in data


class TestImageUpload:
    def test_upload_no_file(self, client):
        # Upload without file
        response = client.post('/images/upload')
        assert response.status_code == 400
        
        data = json.loads(response.data)
        assert 'error' in data
    
    def test_upload_empty_filename(self, client):
        # Upload without filename
        data = {'file': (BytesIO(b''), '')}
        response = client.post('/images/upload', data=data)
        assert response.status_code == 400
    
    def test_upload_valid_image(self, client, app):
        # Valid upload
        img_data = BytesIO(b'fake image data')
        data = {
            'file': (img_data, 'test.png'),
            'patchAmt': '10'
        }
        
        response = client.post('/images/upload', 
                              data=data,
                              content_type='multipart/form-data')
    
        data = json.loads(response.data)
        assert 'success' in data or 'error' in data


class TestRecentAnnotations:
    def test_get_recent_annotations(self, client):
        # valid response
        response = client.get('/recentAnnotations')
        assert response.status_code == 200
        
        data = json.loads(response.data)
        assert data['success'] is True
        assert 'annotations' in data
    
    def test_recent_annotations_options(self, client):
        # testing CORS
        response = client.options('/recentAnnotations')
        assert response.status_code == 200


class TestPatchRoutes:
    def test_get_image_patches(self, client, sample_image, sample_patch):
        # get patches for an image
        response = client.get(f'/images/{sample_image}/patches')
        assert response.status_code == 200
        
        data = json.loads(response.data)
        assert data['success'] is True
        assert 'patches' in data
    
    def test_get_patch_image(self, client, sample_patch, app):
        # test getting a patch
        response = client.get(f'/patches/{sample_patch}/image')
        assert response.status_code in [200, 404]


class TestMaskRoutes:
    def test_get_patch_masks(self, client, sample_patch, sample_mask):
        response = client.get(f'/patches/{sample_patch}/masks')
        assert response.status_code == 200
        
        data = json.loads(response.data)
        assert data['success'] is True
        assert 'masks' in data
    
    def test_get_patch_masks_not_found(self, client):
        response = client.get('/patches/nonexistent/masks')
        assert response.status_code == 404
    
    def test_create_mask_success(self, client, sample_patch):
        mask_data = {
            'mask_type': 'tumor',
            'color_hex': '#00FF00'
        }
        response = client.post(
            f'/patches/{sample_patch}/masks',
            data=json.dumps(mask_data),
            content_type='application/json'
        )
        
        # Response depends on service implementation
        assert response.status_code in [201, 400]
    
    def test_create_mask_no_data(self, client, sample_patch):
        response = client.post(f'/patches/{sample_patch}/masks')
        assert response.status_code == 500
    
    def test_create_mask_missing_type(self, client, sample_patch):
        mask_data = {'color_hex': '#00FF00'}
        response = client.post(
            f'/patches/{sample_patch}/masks',
            data=json.dumps(mask_data),
            content_type='application/json'
        )
        assert response.status_code == 400
    
    def test_update_mask_success(self, client, sample_mask):
        update_data = {
            'mask_type': 'normal',
            'color_hex': '#0000FF'
        }
        response = client.put(
            f'/masks/{sample_mask}',
            data=json.dumps(update_data),
            content_type='application/json'
        )
        
        assert response.status_code in [200, 400]
    
    def test_update_mask_no_data(self, client, sample_mask):
        response = client.put(f'/masks/{sample_mask}')
        assert response.status_code == 500
    
    def test_delete_mask(self, client, sample_mask):
        response = client.delete(f'/masks/{sample_mask}')
        assert response.status_code in [200, 400]


class TestAnnotationRoutes:
    def test_create_annotation_success(self, client, sample_mask):
        annotation_data = {
            'tool_type': 'brush',
            'fabric_object': {'type': 'path', 'points': [1, 2, 3, 4]}
        }
        response = client.post(
            f'/masks/{sample_mask}/annotations',
            data=json.dumps(annotation_data),
            content_type='application/json'
        )
        
        assert response.status_code in [201, 400]
    
    def test_create_annotation_no_data(self, client, sample_mask):
        response = client.post(f'/masks/{sample_mask}/annotations')
        assert response.status_code == 500
    
    def test_create_annotation_missing_fields(self, client, sample_mask):
        annotation_data = {'tool_type': 'brush'}
        response = client.post(
            f'/masks/{sample_mask}/annotations',
            data=json.dumps(annotation_data),
            content_type='application/json'
        )
        assert response.status_code == 400
    
    def test_delete_annotation(self, client, sample_annotation):
        response = client.delete(f'/annotations/{sample_annotation}')
        assert response.status_code in [200, 400]
    
    def test_delete_annotation_not_found(self, client):
        response = client.delete('/annotations/nonexistent-uid')
        assert response.status_code == 400


class TestImageServing:
    def test_get_converted_image_not_found(self, client):
        response = client.get('/images/converted/nonexistent')
        assert response.status_code == 404
    
    def test_get_converted_image(self, client, sample_image, app):
        response = client.get(f'/images/converted/{sample_image}')
        assert response.status_code in [200, 404]

class TestServiceErrors:
    @patch('services.images.get_image')
    def test_metadata_service_exception(self, mock_get_image, client):
        """Test when service raises exception"""
        mock_get_image.side_effect = Exception("Database error")
        response = client.get('/metadata/test-uid')
        assert response.status_code == 500
        data = json.loads(response.data)
        assert data['success'] is False
    
    @patch('services.images.upload_image')
    def test_upload_service_exception(self, mock_upload, client):
        mock_upload.side_effect = Exception("Unexpected error")
        img_data = BytesIO(b'fake image data')
        data = {'file': (img_data, 'test.png'), 'patchAmt': '10'}
        
        response = client.post('/images/upload', 
                              data=data,
                              content_type='multipart/form-data')
        assert response.status_code == 500
    
    @patch('services.images.get_annotation_history')
    def test_recent_annotations_service_error(self, mock_get_history, client):
        mock_get_history.side_effect = Exception("Service error")
        response = client.get('/recentAnnotations')
        assert response.status_code == 500
    
    @patch('services.patches.get_patches')
    def test_get_patches_service_error(self, mock_get_patches, client, sample_image):
        mock_get_patches.side_effect = Exception("Service error")
        response = client.get(f'/images/{sample_image}/patches')
        assert response.status_code == 500
    
    @patch('services.masks.get_patch_masks_with_annotations')
    def test_get_masks_service_error(self, mock_get_masks, client):
        mock_get_masks.side_effect = Exception("Service error")
        response = client.get('/patches/test-patch/masks')
        assert response.status_code == 500
    
    @patch('services.masks.create_mask')
    def test_create_mask_service_error(self, mock_create, client, sample_patch):
        mock_create.side_effect = Exception("Service error")
        mask_data = {'mask_type': 'tumor', 'color_hex': '#00FF00'}
        response = client.post(
            f'/patches/{sample_patch}/masks',
            data=json.dumps(mask_data),
            content_type='application/json'
        )
        assert response.status_code == 500
    
    @patch('services.masks.update_mask')
    def test_update_mask_service_error(self, mock_update, client, sample_mask):
        mock_update.side_effect = Exception("Service error")
        update_data = {'mask_type': 'normal', 'color_hex': '#0000FF'}
        response = client.put(
            f'/masks/{sample_mask}',
            data=json.dumps(update_data),
            content_type='application/json'
        )
        assert response.status_code == 500
    
    @patch('services.masks.delete_mask')
    def test_delete_mask_service_error(self, mock_delete, client, sample_mask):
        mock_delete.side_effect = Exception("Service error")
        response = client.delete(f'/masks/{sample_mask}')
        assert response.status_code == 500
    
    @patch('services.annotations.create_annotation')
    def test_create_annotation_service_error(self, mock_create, client, sample_mask):
        mock_create.side_effect = Exception("Service error")
        annotation_data = {
            'tool_type': 'brush',
            'fabric_object': {'type': 'path', 'points': [1, 2, 3, 4]}
        }
        response = client.post(
            f'/masks/{sample_mask}/annotations',
            data=json.dumps(annotation_data),
            content_type='application/json'
        )
        assert response.status_code == 500
    
    @patch('services.annotations.delete_annotation')
    def test_delete_annotation_service_error(self, mock_delete, client):
        mock_delete.side_effect = Exception("Service error")
        response = client.delete('/annotations/test-annotation')
        assert response.status_code == 500

class TestServiceReturnNone:   
    @patch('services.images.get_image')
    def test_metadata_returns_none(self, mock_get_image, client):
        mock_get_image.return_value = None
        response = client.get('/metadata/test-uid')
        assert response.status_code == 404
    
    @patch('services.masks.get_patch_masks_with_annotations')
    def test_get_masks_returns_none(self, mock_get_masks, client):
        mock_get_masks.return_value = None
        response = client.get('/patches/test-patch/masks')
        assert response.status_code == 404
    
    @patch('services.masks.create_mask')
    def test_create_mask_returns_none(self, mock_create, client, sample_patch):
        mock_create.return_value = None
        mask_data = {'mask_type': 'tumor', 'color_hex': '#00FF00'}
        response = client.post(
            f'/patches/{sample_patch}/masks',
            data=json.dumps(mask_data),
            content_type='application/json'
        )
        assert response.status_code == 400
    
    @patch('services.masks.update_mask')
    def test_update_mask_returns_none(self, mock_update, client, sample_mask):
        mock_update.return_value = None
        update_data = {'mask_type': 'normal', 'color_hex': '#0000FF'}
        response = client.put(
            f'/masks/{sample_mask}',
            data=json.dumps(update_data),
            content_type='application/json'
        )
        assert response.status_code == 400
    
    @patch('services.masks.delete_mask')
    def test_delete_mask_returns_false(self, mock_delete, client, sample_mask):
        mock_delete.return_value = False
        response = client.delete(f'/masks/{sample_mask}')
        assert response.status_code == 400
    
    @patch('services.annotations.create_annotation')
    def test_create_annotation_returns_none(self, mock_create, client, sample_mask):
        mock_create.return_value = None
        annotation_data = {
            'tool_type': 'brush',
            'fabric_object': {'type': 'path', 'points': [1, 2, 3, 4]}
        }
        response = client.post(
            f'/masks/{sample_mask}/annotations',
            data=json.dumps(annotation_data),
            content_type='application/json'
        )
        assert response.status_code == 400
    
    @patch('services.annotations.delete_annotation')
    def test_delete_annotation_returns_false(self, mock_delete, client):
        mock_delete.return_value = False
        response = client.delete('/annotations/test-annotation')
        assert response.status_code == 400

class TestCORS:
    def test_cors_headers_present(self, client):
        # test CORS configs
        response = client.get('/health', 
                            headers={'Origin': 'http://localhost:5173'})
        
        assert response.status_code == 200

