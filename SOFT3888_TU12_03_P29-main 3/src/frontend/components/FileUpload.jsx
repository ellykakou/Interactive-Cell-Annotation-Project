import React, { useRef, useState } from 'react';
import { Paper, Typography, Box, Button, TextField, CircularProgress } from '@mui/material';
import UploadIcon from '@mui/icons-material/UploadFile';
import { useNavigate } from 'react-router-dom';

export default function FileUpload() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [patchAmt, setPatchAmt] = useState(1);
  const [error, setError] = useState('');

  const [isUploading, setIsUploading] = useState(false);

  const openPicker = () => fileInputRef.current?.click();

  const onFileChange = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fileTypeAccepted = /\.(svs|jpg|jpeg|png|tiff)$/i.test(f.name);
    if (!fileTypeAccepted) {
      setError('Only .svs, .jpg, .jpeg, .png, .tiff are supported');
      setFile(null);
      return;
    }
    setError('');
    setFile(f);
  };
  
  const reset = () => {
    setFile(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAnnotate = async () => {
    if (!file) return;
    const amt = Number(patchAmt);
    const isSquare = Number.isInteger(Math.sqrt(amt));
    if (amt <= 0 || (!isSquare)) {
      setError('Patch amount must be a perfect square. (e.g. 1, 4, 9, 16)');
      return;
    }

    const fd = new FormData();
    fd.append('file', file);
    fd.append('patchAmt', patchAmt || 1);
    try {
      setIsUploading(true); //Start loading

      const res = await fetch(`/images/upload`, {
        method: 'POST',
        credentials: "include",
        body: fd,
      });

      // if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) {
        const errorText = await res.text();
        console.log('Server error:', res.status, errorText);
        throw new Error(`HTTP ${res.status}: ${errorText}`);
      }

      const fileData = await res.json().catch(() => { console.log("Request Rejected"); });

      if (!fileData || !fileData.image) {
        throw new Error("Invalid response from server");
      }

      const uid = fileData.image.uid;

      navigate(`/annotate/${uid}`);
    } catch (e) {
      setError('Upload failed. Is the Flask server running on :5050?');
    } finally {
      setIsUploading(false); //End loading
    }
  };

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2, minWidth: '500px' }}>
      <Paper
        elevation={3}
        sx={{
          p: 4,
          paddingBottom: 0,
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          minWidth: '800px',
          minHeight: '200px',
          backgroundColor: '#F5F5F5',
          boxShadow: 'none'
        }}
      >
        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".svs,.jpg,.jpeg,.png,.tiff"
          style={{ display: 'none' }}
          onChange={onFileChange}
          disabled={isUploading}
        />

        <UploadIcon sx={{ fontSize: 50, mb: 2 }} />
        <Typography variant="subtitle2" fontWeight="bold" fontSize={15} gutterBottom>
          Upload Biological Images
        </Typography>
        <Typography variant="subtitle2" fontSize={15} gutterBottom>
          Click the button below to choose a file
        </Typography>
        <Typography variant="caption" fontSize={12} gutterBottom>
          Supports: .SVS, .JPG, .PNG, .TIFF files
        </Typography>

        {!file ? (
          <Button
            variant="contained"
            color="success"
            sx={{ m: 4, paddingLeft: '20px', paddingRight: '20px' }}
            onClick={openPicker}
          >
            Upload File
          </Button>
        ) : (
          <>
            <Typography variant="body2" sx={{ mt: 2 }}>
              Selected: <strong>{file.name}</strong>
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, m: 1 }}>
              <TextField
                fullWidth
                label="Number of Patches"
                type="number"
                value={patchAmt}
                onChange={(e) => setPatchAmt(e.target.value)}
                margin="normal"
                placeholder="1"
              />
            </Box>
            <Box sx={{ display: 'flex', gap: 2, m: 4 }}>
              <Button variant="contained" color="success" onClick={handleAnnotate}>
                Annotate
              </Button>
              <Button variant="outlined" color="inherit" onClick={reset}>
                Upload different file
              </Button>

              {/* Loading Indicator */}
              {isUploading && 
              <CircularProgress size={24}
              thickness = {5}
              sx={{ alignSelf: 'center', color: '#a0a8a0', ml:2, mt: 0.5 }} 
              />}
            </Box>
          </>
        )}

        {error && (
          <Typography color="error" variant="caption" sx={{ mb: 2 }}>
            {error}
          </Typography>
        )}
      </Paper>
    </Box>
  );
}
