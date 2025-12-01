import React from 'react';
import { Card, CardMedia, CardContent, Typography, CardActions, Button, Box } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import { useNavigate } from 'react-router-dom';

export default function AnnotationCard({ data, onDelete }) {
    const navigate = useNavigate();

    const filename = data.filename.split('.')[0];
    const imageUrl = `/images/converted/${data.uid}`;
    console.log('Image data:', data);
    console.log('Image URL:', imageUrl);

    const handleDeleteImage = async () => {
        if (window.confirm('Are you sure you want to delete this image?')) {
            try {
                const response = await fetch(`/images/${data.uid}`, {
                    method: 'DELETE',
                    credentials: 'include',
                });

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }

                const result = await response.json();
                if (result.success) {
                    // Call onDelete callback to update parent component
                    if (onDelete) {
                        onDelete(data.uid);
                    }
                } else {
                    console.error('Failed to delete image:', result.error);
                    alert('Failed to delete image: ' + result.error);
                }
            } catch (error) {
                console.error('Error deleting image:', error);
                alert('Error deleting image');
            }
        }    
    };

    return (
        <Card sx={{backgroundColor: '#F5F5F5', minWidth: "300px"}}>
            <Box sx={{m: 1, backgroundColor: "#ffffff"}}>
                <CardMedia
                    component="img"
                    height="150"
                    // image="/placeholder-image.png"
                    // alt={data.name}

                    image={imageUrl}
                    alt={data.filename || data.name}
                    onError={(e) => {
                        // Fallback to placeholder if image fails to load
                        e.target.src = "/placeholder-image.png";
                    }}
                />
            </Box>
            <CardContent>
                <Typography variant="subtitle1">{data.filename}</Typography>
                <Typography variant="body2">Masks: {data.num_masks}</Typography>
                <Typography variant="body2">Size: {data.size_mb}</Typography>
            </CardContent>

            <CardActions>
                <Button size="small" variant="contained" color='success' onClick={() => navigate(`/annotate/${data.uid}`)}>
                    Annotate
                </Button>
                <Button size="small" onClick={handleDeleteImage}>
                    <DeleteIcon color="action" />
                </Button>
            </CardActions>

        </Card>
    );
}
