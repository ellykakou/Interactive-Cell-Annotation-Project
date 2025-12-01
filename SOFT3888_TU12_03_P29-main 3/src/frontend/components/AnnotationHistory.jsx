import React, { useEffect, useState } from 'react';
import { Typography, Grid, Box } from '@mui/material';
import AnnotationCard from './AnnotationCard';

export default function AnnotationHistory() {

  /* Dummy data that can be used to show the AnnotationHistory works. 
   - Defined structure of data required for Annotation Component to work. 
   - I have left it here to make it easier for backend developers.
  [
    { "id": 1, "name": "Image3.png", "masks": 3, "size": "0.5 MB" },
    { "id": 2, "name": "Image2.jpg", "masks": 0, "size": "1.2 MB" },
    { "id": 3, "name": "Image3.png", "masks": 5, "size": "0.8 MB" },
    { "id": 4, "name": "Image4.png", "masks": 2, "size": "0.9 MB" },
  ]*/

  const [annotations, setAnnotations] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchAnnotations() {
      try {
        const res = await fetch(`/recentAnnotations`, {
          method: "GET",
          credentials: "include"
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setAnnotations(data.annotations || []);
      } catch (err) {
        setError('Failed to load annotations');
        console.error(err);
      }
    }
    fetchAnnotations();
  }, []);

  const handleDelete = (uid) => {
    // Remove the deleted image from the state
    setAnnotations((prevAnnotations) =>
      prevAnnotations.filter((annotation) => annotation.uid !== uid)
    );
  };

  return (
    <Box sx={{ marginTop: 3, marginBottom: 5, px: 2 }}>
      <Typography variant="h6" fontWeight="bold" paddingBottom="5px" gutterBottom>
        Recent Annotations
      </Typography>

      {error && (
        <Typography color="error" variant="body2" gutterBottom>
          {error}
        </Typography>
      )}

      <Grid container spacing={2} justifyContent="flex-start">
        {annotations.map((annotation) => (
          <Grid
            item
            xs={12}
            sm={6}
            md={3}
            key={annotation.uid}
            sx={{ display: 'flex', maxWidth: '85%' }}
          >
            <AnnotationCard data={annotation} onDelete={handleDelete} />
          </Grid>
        ))}
      </Grid>
    </Box>
  );
}
