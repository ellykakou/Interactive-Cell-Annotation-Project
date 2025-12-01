import React from "react";
import { Tabs, Tab } from "@mui/material";


export default function PatchTabs({ patches, selectedPatchIndex, onChange }) {

    // patches - List of patches in the format {id, name, url}
    // selectedPatchIndex - The index of the patch currently selected (index of patches list)
    // onChange - function to set currently selected Patch Index

    const handleTabChange = (e, newValue) => {
        onChange(newValue);
    };

    return (
        <Tabs
            value={selectedPatchIndex}
            onChange={handleTabChange}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#f5f5f5' }}
        >
            {patches.map((patch, idx) => (
                <Tab
                    key={patch.uid || idx}
                    label={patch.name || `Patch ${idx + 1}`}
                    sx={{ minWidth: 100 }} // prevents tabs from being too small
                />
            ))}
        </Tabs>
    );
}