import React, { useEffect, useState } from 'react';
import { Paper, Box, Typography, Stack, Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';

const whiteBtnSx = {
  bgcolor: '#FFFFFF',
  color: 'text.primary',
  borderRadius: 2,
  boxShadow: 1,
  textTransform: 'none',
  '&:hover': { bgcolor: '#FFFFFF', boxShadow: 2 },
  px: 2,
};

export default function MenuOptions({
  fileId,
  maskCount,
  onBack,
  onZoomIn = () => {},
  onZoomOut = () => {},
  onSave = () => {},
  onResetZoom = () => {},
  onExport = () => {},
  zoom = 100,
}) {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    async function fetchMeta() {
      try {
        const res = await fetch(`/metadata/${fileId}`);
        // const res = await fetch(`http://127.0.0.1:5050/metadata/:uid}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        // if (alive) setMeta(data);
        if (alive) {
          if (data.success && data.metadata) {
            setMeta(data.metadata);
            // console.log('Set metadata:', data.metadata);
          } else {
            // console.error('Unexpected data structure:', data);
            setError('Invalid response format');
          }
        }

      } catch (e) {
        if (alive) setError('Could not load file details');
      }
    }
    if (fileId) fetchMeta();
    return () => { alive = false; };
  }, [fileId]);

  const displayName = meta?.filename || `unknown.png`;
  const displayMasks = maskCount || 0;

  return (
    <Paper
      elevation={0}
      square
      sx={{
        bgcolor: '#F5F5F5',
        borderBottom: '1px solid #E0E0E0',
        px: 2,
        py: 1.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minHeight: 56, width: '100%' }}>
        <Button onClick={onBack} startIcon={<ArrowBackIcon />} sx={whiteBtnSx}>
          Back to Gallery
        </Button>

        {/* Filename + mask count in a flex area with ellipsis */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0, flex: 1 }}>
          <Typography
            variant="h6"
            fontWeight="bold"
            noWrap
            title={displayName}
            sx={{ minWidth: 0, maxWidth: '100%' }}
          >
            {displayName}
          </Typography>

          <Typography variant="body1" sx={{ whiteSpace: 'nowrap' }}>
            Masks: {displayMasks}
          </Typography>

          {error && (
            <Typography variant="body2" color="error" sx={{ ml: 1, whiteSpace: 'nowrap' }}>
              {error}
            </Typography>
          )}
        </Box>

        {/* Right-side actions: Zoom + Save/Download */}
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          {Math.round(zoom) !== 100 && (
            <Button onClick={onResetZoom} sx={whiteBtnSx}>
              Fit to Screen
            </Button>
          )}
          <Button onClick={onZoomOut} sx={whiteBtnSx}>Zoom -</Button>
          <Typography variant="body2" sx={{ minWidth: '60px', textAlign: 'center', alignSelf: 'center' }}>
            {Math.round(zoom || 100)}%
          </Typography>
          <Button onClick={onZoomIn} sx={whiteBtnSx}>Zoom +</Button>
          {/* <Button onClick={onSave} sx={whiteBtnSx}>Save</Button> */}
          <Button onClick={onExport} sx={whiteBtnSx}>Export Annotation</Button>
        </Stack>
      </Box>
    </Paper>
  );
}
