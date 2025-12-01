import pytest
from unittest.mock import patch, MagicMock

from services.masks import create_mask, update_mask, delete_mask, get_patch_masks_with_annotations


class TestMaskService:

    @patch('services.masks.db.session')
    @patch('services.masks.Patch')
    @patch('services.masks.MaskCategory')
    def test_create_mask_success(self, mock_mask_model, mock_patch_model, mock_session):
        mock_patch = MagicMock()
        mock_patch_model.query.get.return_value = mock_patch

        mock_mask_model.query.filter_by.return_value.first.return_value = None

        mock_new_mask = MagicMock()
        mock_new_mask.to_dict.return_value = {'uid': 'mock-uid', 'mask_type': 'type1'}

        mock_mask_model.return_value = mock_new_mask

        result = create_mask('patch-uid', 'type1', '#00FF00')

        assert result == {'uid': 'mock-uid', 'mask_type': 'type1'}
        mock_session.add.assert_called_once()
        mock_session.commit.assert_called_once()

    @patch('services.masks.Patch')
    def test_create_mask_patch_not_found(self, mock_patch_model):
        mock_patch_model.query.get.return_value = None
        result = create_mask('invalid-uid', 'type1')
        assert result is None

    @patch('services.masks.Patch')
    @patch('services.masks.MaskCategory')
    def test_create_mask_duplicate_type(self, mock_mask_model, mock_patch_model):
        mock_patch = MagicMock()
        mock_patch_model.query.get.return_value = mock_patch

        mock_mask_model.query.filter_by.return_value.first.return_value = MagicMock()
        result = create_mask('patch-uid', 'duplicate-type')
        assert result is None

    @patch('services.masks.db.session')
    @patch('services.masks.Patch')
    @patch('services.masks.MaskCategory')
    def test_create_mask_exception(self, mock_mask_model, mock_patch_model, mock_session):
        mock_patch_model.query.get.return_value = MagicMock()
        mock_mask_model.query.filter_by.return_value.first.return_value = None
        mock_mask_model.side_effect = Exception("DB Error")

        result = create_mask('patch-uid', 'type1')
        assert result is None
        mock_session.rollback.assert_called_once()

    @patch('services.masks.db.session')
    @patch('services.masks.MaskCategory')
    def test_update_mask_success(self, mock_mask_model, mock_session):
        mock_mask = MagicMock()
        mock_mask.to_dict.return_value = {'uid': 'mask-uid', 'mask_type': 'updated'}
        mock_mask_model.query.get.return_value = mock_mask

        mock_mask_model.query.filter_by.return_value.filter.return_value.first.return_value = None

        result = update_mask('mask-uid', mask_type='updated', color_hex='#123456')

        assert result['mask_type'] == 'updated'
        mock_session.commit.assert_called_once()

    @patch('services.masks.MaskCategory')
    def test_update_mask_not_found(self, mock_mask_model):
        mock_mask_model.query.get.return_value = None
        result = update_mask('nonexistent-mask')
        assert result is None

    @patch('services.masks.MaskCategory')
    def test_update_mask_duplicate_type(self, mock_mask_model):
        mask = MagicMock()
        mask.patch_uid = 'patch-uid'
        mock_mask_model.query.get.return_value = mask

        mock_mask_model.query.filter_by.return_value.filter.return_value.first.return_value = MagicMock()

        result = update_mask('mask-uid', mask_type='duplicate-type')
        assert result is None

    @patch('services.masks.db.session')
    @patch('services.masks.MaskCategory')
    def test_update_mask_exception(self, mock_mask_model, mock_session):
        mock_mask = MagicMock()
        mock_mask_model.query.get.return_value = mock_mask

        mock_mask_model.query.filter_by.return_value.filter.return_value.first.return_value = None

        mock_session.commit.side_effect = Exception("Commit failed")

        result = update_mask('mask-uid', mask_type='type1')

        assert result is None
        mock_session.rollback.assert_called_once()

    @patch('services.masks.db.session')
    @patch('services.masks.MaskCategory')
    def test_delete_mask_success(self, mock_mask_model, mock_session):
        mask = MagicMock()
        mock_mask_model.query.get.return_value = mask

        result = delete_mask('mask-uid')

        assert result is True
        mock_session.delete.assert_called_once_with(mask)
        mock_session.commit.assert_called_once()

    @patch('services.masks.MaskCategory')
    def test_delete_mask_not_found(self, mock_mask_model):
        mock_mask_model.query.get.return_value = None
        result = delete_mask('nonexistent')
        assert result is False

    @patch('services.masks.db.session')
    @patch('services.masks.MaskCategory')
    def test_delete_mask_exception(self, mock_mask_model, mock_session):
        mask = MagicMock()
        mock_mask_model.query.get.return_value = mask
        mock_session.commit.side_effect = Exception("Fail")

        result = delete_mask('mask-uid')
        assert result is False
        mock_session.rollback.assert_called_once()

    @patch('services.masks.Patch')
    def test_get_patch_masks_with_annotations_success(self, mock_patch_model):
        mock_mask = MagicMock()
        mock_mask.to_dict.return_value = {'uid': 'mask1'}
        patch = MagicMock()
        patch.mask_categories = [mock_mask]
        mock_patch_model.query.get.return_value = patch

        result = get_patch_masks_with_annotations('patch-uid')

        assert result == [{'uid': 'mask1'}]

    @patch('services.masks.Patch')
    def test_get_patch_masks_with_annotations_patch_not_found(self, mock_patch_model):
        mock_patch_model.query.get.return_value = None
        result = get_patch_masks_with_annotations('nonexistent')
        assert result is None
