import React from 'react';
import { Container, Typography, Box } from '@mui/material';
import HomeHeader from '../components/HomeHeader';
import FileUpload from '../components/FileUpload';
import AnnotationHistory from '../components/AnnotationHistory';

export default function HomePage() {
  return (
    <>
      <HomeHeader />
      <Container sx={{ mt: 4, backgroundColor: '#ffffff' }}>
        <Typography variant="h5" align="center" fontWeight="bold" gutterBottom>
          Interactive Cell Annotations
        </Typography>
        <Box sx={{ maxWidth: "500px", mx: "auto", textAlign: "center" }}>
          <Typography fontSize={16.88} gutterBottom fontWeight="light">
            Upload biological images and create precise annotations with our interactive mask creation tools.
          </Typography>
        </Box>

        <FileUpload />

      </Container>
      <Box sx={{ mt: 4, ml: 15, mr: 0 }}>
        <AnnotationHistory />
      </Box>
    </>
  );
}
