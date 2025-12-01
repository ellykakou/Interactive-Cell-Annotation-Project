import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, Box, Typography, FormGroup, FormControlLabel, Checkbox,
  Select, MenuItem, InputLabel, FormControl, TextField, Divider, Chip, Stack, Alert
} from '@mui/material';

/**
 * Export annotations modal with real functionality
 * Props:
 *  - open: boolean
 *  - onClose: () => void
 *  - masks?: Array<{ uid: string, mask_type: string, color?: string }>
 *  - defaultFilename?: string
 *  - canvasRef: React ref to CanvasEditor component
 *  - currentPatchUid?: string - current patch being viewed
 */
export default function ExportModal({
  open,
  onClose,
  masks = [],
  defaultFilename = 'export',
  canvasRef = null,
  currentPatchUid = null
}) {
  const [selectedMaskIds, setSelectedMaskIds] = useState([]);
  const [format, setFormat] = useState('png'); // 'png' | 'jpeg' | 'tiff'
  const [filename, setFilename] = useState(defaultFilename);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  useEffect(() => {
    if (open) {
      setFilename(defaultFilename);
      setSelectedMaskIds(masks.map(m => m.uid)); // Select all by default
      setExportError('');
      generatePreview(masks.map(m => m.uid));
    }
  }, [open, masks, defaultFilename]);

  // Generate preview when mask selection changes
  useEffect(() => {
    if (open && canvasRef?.current) {
      generatePreview(selectedMaskIds);
    }
  }, [selectedMaskIds, open]);

  const toggleMask = (uid) => {
    setSelectedMaskIds(prev =>
      prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]
    );
  };

  // Generate preview thumbnail

  const generatePreview = async (maskIds) => {
    if (!canvasRef?.current?.generatePreview) {
      setPreviewUrl(null);
      return;
    }

    try {
      const preview = canvasRef.current.generatePreview(maskIds);
      setPreviewUrl(preview);
    } catch (error) {
      console.error('Preview generation failed:', error);
      setPreviewUrl(null);
    }
  };



  const handleDownload = async () => {
    if (!canvasRef?.current?.exportCanvas) {
      setExportError('Canvas export not available');
      return;
    }

    if (selectedMaskIds.length === 0) {
      setExportError('Please select at least one mask to export');
      return;
    }

    setIsExporting(true);
    setExportError('');

    try {
      if (format === 'tiff') {
        // TIFF requires server-side conversion
        await handleTiffExport();
      } else {
        // PNG/JPEG can be exported directly from canvas
        await handleClientSideExport();
      }

      onClose();
    } catch (error) {
      console.error('Export failed:', error);
      setExportError(`Export failed: ${error.message}`);
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * Handle client-side export for PNG and JPEG
   */
  const handleClientSideExport = async () => {
    const quality = format === 'jpeg' ? 0.9 : 1.0;
    const dataUrl = await canvasRef.current.exportCanvas(selectedMaskIds, format, quality);

    if (!dataUrl) {
      throw new Error('Export failed - no data returned');
    }

    // Create download link
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${filename || 'export'}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleTiffExport = async () => {
    // First get PNG data from canvas
    const pngDataUrl = await canvasRef.current.exportCanvas(selectedMaskIds, 'png', 1.0);

    if (!pngDataUrl) {
      throw new Error('Failed to generate canvas data for TIFF conversion');
    }

    // Convert data URL to blob
    const response = await fetch(pngDataUrl);
    const blob = await response.blob();

    // Create form data for backend
    const formData = new FormData();
    formData.append('image', blob, 'canvas_export.png');
    formData.append('target_format', 'tiff');
    formData.append('filename', filename || 'export');

    // Send to backend for TIFF conversion
    const convertResponse = await fetch(`/api/export/convert-to-tiff`, {
      method: 'POST',
      body: formData
    });

    if (!convertResponse.ok) {
      const errorData = await convertResponse.json().catch(() => ({}));
      throw new Error(errorData.error || 'TIFF conversion failed');
    }

    // Download the converted TIFF
    const tiffBlob = await convertResponse.blob();
    const downloadUrl = URL.createObjectURL(tiffBlob);

    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `${filename || 'export'}.tiff`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Clean up object URL
    URL.revokeObjectURL(downloadUrl);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Export Annotations (MVP)</DialogTitle>
      <DialogContent dividers>
        <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
          <TextField
            label="Filename"
            size="small"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
          />
          <FormControl size="small" sx={{ minWidth: 120 }}>
            <InputLabel id="fmt-lbl">Format</InputLabel>
            <Select
              labelId="fmt-lbl"
              label="Format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              <MenuItem value="png">PNG</MenuItem>
              <MenuItem value="jpeg">JPEG</MenuItem>
              <MenuItem value="tiff">TIFF</MenuItem>
            </Select>
          </FormControl>
        </Stack>

        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Select masks to include:
        </Typography>
        <FormGroup sx={{ mb: 2 }}>
          {masks.map(m => (
            <FormControlLabel
              key={m.uid}
              control={
                <Checkbox
                  checked={selectedMaskIds.includes(m.uid)}
                  onChange={() => toggleMask(m.uid)}
                />
              }
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ width: 12, height: 12, bgcolor: m.color || '#999', borderRadius: '2px', border: '1px solid #ccc' }} />
                  <Typography variant="body2">{m.mask_type || m.uid}</Typography>
                </Box>
              }
            />
          ))}
        </FormGroup>

        <Divider sx={{ my: 2 }} />

        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Preview
        </Typography>
        <Box
          sx={{
            width: '100%',
            height: 180,
            bgcolor: '#fafafa',
            border: '1px dashed #cfd8dc',
            borderRadius: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'text.secondary',
            fontSize: 14,
            overflow: 'hidden'
          }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Export preview"
              style={{
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain'
              }}
            />
          ) : (
            <Typography variant="body2" color="text.secondary">
              {selectedMaskIds.length === 0 ? 'Select masks to see preview' : 'Generating preview...'}
            </Typography>
          )}
        </Box>

        <Box sx={{ mt: 2 }}>
          <Chip
            size="small"
            variant="outlined"
            label={`${selectedMaskIds.length} mask${selectedMaskIds.length === 1 ? '' : 's'} selected`}
          />
        </Box>

        {exportError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {exportError}
          </Alert>
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} disabled={isExporting}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleDownload}
          disabled={isExporting || selectedMaskIds.length === 0}
        >
          {isExporting ? 'Exporting...' : 'Download'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
