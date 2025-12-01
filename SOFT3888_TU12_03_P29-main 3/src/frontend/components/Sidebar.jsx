import React, { useEffect, useState } from 'react';
import { 
  Box, 
  Typography, 
  Button, 
  Stack, 
  Divider, 
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Menu,
  MenuItem,
  Badge,
  Checkbox
} from '@mui/material';
import { 
  Add as AddIcon, 
  MoreVert as MoreVertIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Palette as PaletteIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon
} from '@mui/icons-material';
import { ChromePicker } from 'react-color';

const whiteBtnSx = {
  justifyContent: 'flex-start',
  bgcolor: '#FFFFFF',
  color: 'text.primary',
  borderRadius: 2,
  boxShadow: 1,
  textTransform: 'none',
  border: '1px solid #E0E0E0',
  '&:hover': { bgcolor: '#FFFFFF', boxShadow: 2 },
  px: 1.5,
};

const selectedMaskSx = {
  ...whiteBtnSx,
  bgcolor: '#E3F2FD',
  borderColor: '#2196F3',
  '&:hover': { bgcolor: '#E3F2FD', boxShadow: 2 },
};

export default function Sidebar({ 
  imageId, 
  masks = [], 
  selectedMask, 
  visibleMaskIds = [],
  onMaskSelect, 
  onMaskCreate, 
  onMaskUpdate, 
  onMaskDelete,
  onToggleMaskVisibility,
  selectedMaskIds,
  onToggleMaskSelected,
  onSelectAll,
  onClearSelection,
  onHideSelected,
  onDeleteSelected,
}) {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingMask, setEditingMask] = useState(null);
  const [newMaskName, setNewMaskName] = useState('');
  const [newMaskColor, setNewMaskColor] = useState('#FF0000');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [menuMask, setMenuMask] = useState(null);

  const allSelected = masks.length > 0 && selectedMaskIds && selectedMaskIds.size === masks.length; 
  const anySelected = selectedMaskIds && selectedMaskIds.size > 0;
  const anyHiddenAmongSelected =
    !!anySelected &&
    masks.some(m => selectedMaskIds.has(m.uid) && !visibleMaskIds.includes(m.uid));


  const handleCreateMask = () => {
    if (newMaskName.trim()) {
      onMaskCreate(newMaskName.trim(), newMaskColor);
      setNewMaskName('');
      setNewMaskColor('#FF0000');
      setCreateDialogOpen(false);
    }
  };

  const handleEditMask = () => {
    if (editingMask && newMaskName.trim()) {
  onMaskUpdate(editingMask.uid, newMaskName.trim(), newMaskColor);
      setEditDialogOpen(false);
      setEditingMask(null);
      setNewMaskName('');
      setNewMaskColor('#FF0000');
    }
  };

  const handleMenuOpen = (event, mask) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
    setMenuMask(mask);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
    setMenuMask(null);
  };

  const handleEditClick = () => {
    setEditingMask(menuMask);
    setNewMaskName(menuMask.mask_type);
    setNewMaskColor(menuMask.color);
    setEditDialogOpen(true);
    handleMenuClose();
  };

  const handleDeleteClick = () => {
    if (menuMask) {
  onMaskDelete(menuMask.uid);
    }
    handleMenuClose();
  };

  const openCreateDialog = () => {
    setNewMaskName('');
    setNewMaskColor('#FF0000');
    setCreateDialogOpen(true);
  };

  return (
    <Box sx={{ mx: 3, my: 3, minWidth: '250px', maxWidth: '250px', overflow: 'auto' }}>
      <Typography variant="h6" fontWeight="bold" gutterBottom>
        Masks
      </Typography>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        {/* Select All*/}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <Checkbox
            size="small"
            checked={allSelected}
            onChange={allSelected ? onClearSelection : onSelectAll}
            sx={{ p: 0.5 }}
            slotProps={{ input: { 'aria-label': 'Select all masks' } }} 
          />
          <Typography variant="body2">Select All</Typography>
        </Box>

        {/* Hide selected / show selected */}
        <IconButton
          size="small"
          disabled={!anySelected}
          onClick={onHideSelected}
          sx={{ ml: 0.5 }}
          aria-label={anyHiddenAmongSelected ? 'Unhide selected' : 'Hide selected'}
        >
          {anyHiddenAmongSelected ? (
            <VisibilityIcon fontSize="small" />      // shows if clicking will UNHIDE
          ) : (
            <VisibilityOffIcon fontSize="small" />   // shows if clicking will HIDE
          )}
        </IconButton>

        {/* Delete selected*/}
        <IconButton
          size="small"
          color="error"
          disabled={!anySelected}
          onClick={onDeleteSelected}
          aria-label="Delete selected"
        >
          <DeleteIcon fontSize="small" />
        </IconButton>

        {/* Count */}
        <Typography variant="caption" sx={{ ml: 'auto', opacity: 0.7 }}>
          {selectedMaskIds ? selectedMaskIds.size : 0} selected
        </Typography>
      </Box>

      <Stack spacing={1.2} sx={{ maxHeight: '60vh', overflow: 'auto' }}>

        {masks.map((mask) => (
          <Box 
            key={mask.uid} 
            sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 0.5 }}
          > 
            <Checkbox
              size="small"
              checked={!!selectedMaskIds && selectedMaskIds.has(mask.uid)}
              onChange={(e) => {
                e.stopPropagation();
                onToggleMaskSelected && onToggleMaskSelected(mask.uid);
              }}
              sx={{ p: 0.5 }} 
              slotProps={{ input: { 'aria-label': `select ${mask.mask_type || mask.uid}` } }} 
            />
              
            
            <Button
              onClick={() => onMaskSelect(mask)}
              sx={{
                ...(selectedMask?.uid === mask.uid ? selectedMaskSx : whiteBtnSx),
                borderLeft: `6px solid ${mask.color}`,
                width: '100%',
                pr: 5, // Make room for menu button
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                opacity: visibleMaskIds.includes(mask.uid) ? 1 : 0.5
              }}
            >
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                  {mask.mask_type}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {mask.count || 0} annotations
                </Typography>
              </Box>
            </Button>

            {/* Visibility toggle */}
            <IconButton
              size="small"
              onClick={(e) => { e.stopPropagation(); onToggleMaskVisibility && onToggleMaskVisibility(mask.uid); }}
              sx={{
                position: 'absolute',
                right: 32,
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 1
              }}
            >
              {visibleMaskIds.includes(mask.uid) ? (
                <VisibilityIcon fontSize="small" />
              ) : (
                <VisibilityOffIcon fontSize="small" />
              )}
            </IconButton>

            <IconButton
              size="small"
              onClick={(e) => handleMenuOpen(e, mask)}
              sx={{
                position: 'absolute',
                right: 4,
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 1
              }}
            >
              <MoreVertIcon fontSize="small" />
            </IconButton>
          </Box>
        ))}

        <Button 
          onClick={openCreateDialog}
          startIcon={<AddIcon />}
          sx={whiteBtnSx}
        >
          Add New Mask
        </Button>
      </Stack>

      <Divider sx={{ my: 2 }} />

      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Select a mask above to start drawing annotations. Use the tools in the canvas to draw freehand, rectangles, or ellipses.
      </Typography>

      {/* Create Mask Dialog */}
      <Dialog open={createDialogOpen} onClose={() => setCreateDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create New Mask</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            label="Mask Name"
            value={newMaskName}
            onChange={(e) => setNewMaskName(e.target.value)}
            margin="normal"
            placeholder="e.g., Blood Cells, Nuclei, etc."
          />
          
          <Box sx={{ mt: 2, mb: 1 }}>
            <Typography variant="body2" gutterBottom>Color</Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box
                onClick={() => setShowColorPicker(!showColorPicker)}
                sx={{
                  width: 40,
                  height: 40,
                  backgroundColor: newMaskColor,
                  border: '2px solid #ccc',
                  borderRadius: 1,
                  cursor: 'pointer'
                }}
              />
              <Typography variant="body2">{newMaskColor}</Typography>
            </Box>
            
            {showColorPicker && (
              <Box sx={{ mt: 2 }}>
                <ChromePicker
                  color={newMaskColor}
                  onChange={(color) => setNewMaskColor(color.hex)}
                />
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleCreateMask} variant="contained" disabled={!newMaskName.trim()}>
            Create Mask
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Mask Dialog */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit Mask</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            label="Mask Name"
            value={newMaskName}
            onChange={(e) => setNewMaskName(e.target.value)}
            margin="normal"
          />
          
          <Box sx={{ mt: 2, mb: 1 }}>
            <Typography variant="body2" gutterBottom>Color</Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box
                onClick={() => setShowColorPicker(!showColorPicker)}
                sx={{
                  width: 40,
                  height: 40,
                  backgroundColor: newMaskColor,
                  border: '2px solid #ccc',
                  borderRadius: 1,
                  cursor: 'pointer'
                }}
              />
              <Typography variant="body2">{newMaskColor}</Typography>
            </Box>
            
            {showColorPicker && (
              <Box sx={{ mt: 2 }}>
                <ChromePicker
                  color={newMaskColor}
                  onChange={(color) => setNewMaskColor(color.hex)}
                />
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleEditMask} variant="contained" disabled={!newMaskName.trim()}>
            Update Mask
          </Button>
        </DialogActions>
      </Dialog>

      {/* Mask Menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
      >
        <MenuItem onClick={handleEditClick}>
          <EditIcon fontSize="small" sx={{ mr: 1 }} />
          Edit
        </MenuItem>
        <MenuItem onClick={handleDeleteClick}>
          <DeleteIcon fontSize="small" sx={{ mr: 1 }} />
          Delete
        </MenuItem>
      </Menu>
    </Box>
  );
}
