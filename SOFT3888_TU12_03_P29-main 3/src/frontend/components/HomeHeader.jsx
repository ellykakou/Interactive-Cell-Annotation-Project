import React from 'react';
import { AppBar, Toolbar, Typography, Box } from '@mui/material';
import BiotechIcon from '@mui/icons-material/Biotech';

export default function HomeHeader() {
  return (
    <AppBar position="static" sx={{ backgroundColor: '#F5F5F5', boxShadow: 'none', m: 0, p: 1}} >
      <Toolbar>
      <a href="/">
        <BiotechIcon color="success" fontSize='large' sx={{m: 1}} href="/"  />
      </a>
        <Box display="flex" flexDirection="column" padding="10px">
          <Typography variant="h6" fontWeight="bold" component="div" color="black">
            Cell Annotations
          </Typography>

          <Typography variant="subtitle2" fontStyle="oblique" sx={{ lineHeight: 1.2, mt: 0, color: "black" }}>
            Biological Image Annotation Platform
          </Typography>
        </Box>
      </Toolbar>
    </AppBar>
  );
}
