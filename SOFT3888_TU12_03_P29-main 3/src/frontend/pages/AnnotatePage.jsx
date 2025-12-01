import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Box, Alert, Snackbar } from '@mui/material';
import Sidebar from '../components/Sidebar';
import CanvasEditor from '../components/CanvasEditor';
import MenuOptions from '../components/MenuOptions';
import PatchTabs from '../components/PatchTabs';
import ExportModal from '../components/ExportModal';

export default function AnnotatePage() {
  const { uid } = useParams(); // image uid
  console.log("Annotate page UID:", uid);
  const navigate = useNavigate();

  // State management
  const [masks, setMasks] = useState([]); // masks for current patch
  const [selectedMask, setSelectedMask] = useState(null); // object with uid
  const [zoom, setZoom] = useState(100);
  // Maintain visibility per patch: { [patchUid]: string[] }
  const [visibleMaskIdsByPatch, setVisibleMaskIdsByPatch] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [patches, setPatches] = useState([]);
  const [selectedPatchUid, setSelectedPatchUid] = useState(null);
  const [masksByPatch, setMasksByPatch] = useState({}); // { [patchUid]: Mask[] }
  const [exportOpen, setExportOpen] = useState(false);

  // Ref for CanvasEditor to access export methods
  const canvasRef = useRef(null);
  const [selectedMaskIds, setSelectedMaskIds] = useState(new Set()); // For multi-select

  const fetchPatches = async () => {
    try {
      const res = await fetch(`/images/${uid}/patches`);
      const data = await res.json();
      if (data.success) {
        const normalized = (data.patches || []).map(p => ({
          uid: p.uid,
          name: p.name || `Patch ${p.patch_number}`,
          url: p.url || (p.file_path ? `/storage/${p.file_path}` : ''),
        }));
        setPatches(normalized);
        if (normalized.length > 0) setSelectedPatchUid(normalized[0].uid);
      } else {
        setError('Failed to load patches');
      }
    } catch (err) {
      console.error('Error fetching patches:', err);
      setError('Error fetching patches');
    }
  }

  // Navigation handler
  const handleBack = useCallback(() => navigate('/'), [navigate]);

  // Fetch masks (with annotations) for selected patch
  const fetchMaskData = useCallback(async () => {
    if (!selectedPatchUid) return;
    try {
      setLoading(true);
      // if (masksByPatch[selectedPatchUid]) {
      //   setMasks(masksByPatch[selectedPatchUid]);
      //   return;
      // }
      const res = await fetch(`/patches/${selectedPatchUid}/masks`);
      const data = await res.json();
      if (data.success) {
        const nextMasks = data.masks || [];
        setMasksByPatch(prev => ({ ...prev, [selectedPatchUid]: nextMasks }));
        setMasks(nextMasks);

        setVisibleMaskIdsByPatch(prev => {
          if(!prev[selectedPatchUid]) {
            // First time loading patch
            return { ...prev, [selectedPatchUid]: nextMasks.map(m => m.uid) };
          }
          // Patch already has visibility state
          const maskIdSet = new Set(nextMasks.map(m => m.uid));
          const reconciled = prev[selectedPatchUid].filter(id => maskIdSet.has(id));
          return { ...prev, [selectedPatchUid]: reconciled };
        });

      } else setError('Failed to load masks');
    } catch (err) {
      setError('Failed to fetch image data');
      console.error('Error fetching image data:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedPatchUid]);

  const showInitialMasks = () => {
    if (!selectedPatchUid) return;
    if (masks && masks.length) {
      // Initialize or reconcile visibility for this patch only
      setVisibleMaskIdsByPatch((prev) => {
        const current = prev[selectedPatchUid];
        if (Array.isArray(current)) {
          const maskIdSet = new Set(masks.map(m => m.uid));
          const reconciled = current.filter(id => maskIdSet.has(id));
          // If currently empty but masks exist, assume uninitialized -> show all
          if (reconciled.length === 0 && masks.length > 0) {
            return { ...prev, [selectedPatchUid]: masks.map(m => m.uid) };
          }
          if (reconciled.length !== current.length) {
            return { ...prev, [selectedPatchUid]: reconciled };
          }
          return prev; // no change
        }
        // Default: show all masks for this patch on first load
        return { ...prev, [selectedPatchUid]: masks.map(m => m.uid) };
      });
    }
  }

  // Load patches on image uid change
  useEffect(() => {
    fetchPatches();
  }, [uid]);

  // Load masks when selected patch changes
  useEffect(() => {
    fetchMaskData();
  }, [fetchMaskData, selectedPatchUid]);

  // Reset selected mask (single + multi-select) when switching patches to avoid cross-patch selection
  useEffect(() => {
    setSelectedMask(null);
    setSelectedMaskIds(new Set());
    // Eagerly initialize visibility for the new patch if masks already known
    if (selectedPatchUid && Array.isArray(masksByPatch[selectedPatchUid])) {
      const ms = masksByPatch[selectedPatchUid];
      if (ms.length) {
        setVisibleMaskIdsByPatch((prev) => (
          prev[selectedPatchUid] && prev[selectedPatchUid].length
            ? prev
            : { ...prev, [selectedPatchUid]: ms.map(m => m.uid) }
        ));
      }
    }
  }, [selectedPatchUid, masksByPatch]);

  // Recompute visible masks when masks list updates
  useEffect(() => {
    showInitialMasks();
  }, [masks, selectedPatchUid]);

  useEffect(() => {
  if (selectedMask && masks.length) {
    const updated = masks.find(m => m.uid === selectedMask.uid);
    if (updated && updated !== selectedMask) setSelectedMask(updated);
  }
}, [masks, selectedMask]);



  // fetchMaskData moved into useCallback above

  // Mask management handlers

  // Multi-select helpers
  const toggleMaskSelected = (maskUid) => {
    setSelectedMaskIds((prev) => {
      const next = new Set(prev);
      next.has(maskUid) ? next.delete(maskUid) : next.add(maskUid);
      return next;
    });
  };

  const selectAllMasks = () => {
    setSelectedMaskIds(new Set((masks || []).map(m => m.uid)));
  };

  const clearAllMasks = () => {
    setSelectedMaskIds(new Set());
  };

  const clearSelection = () => setSelectedMaskIds(new Set());
    
  // Single select handler
  const handleMaskSelect = (mask) => {
    setSelectedMask(mask);
  };

  const handleMaskCreate = async (maskType, colorHex) => {
    try {
      const response = await fetch(`/patches/${selectedPatchUid}/masks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mask_type: maskType,
          color_hex: colorHex,
        }),
      });

      if (!response.ok) throw new Error('Failed to create mask');
      const data = await response.json();

      if (data.success) {
        const newMask = data.mask;
        setMasks(prev => [...prev, newMask]);
        setMasksByPatch(prev => ({ ...prev, [selectedPatchUid]: [...(prev[selectedPatchUid] || []), newMask] }));
        setVisibleMaskIdsByPatch((prev) => {
          const cur = prev[selectedPatchUid] || [];
          return { ...prev, [selectedPatchUid]: [...cur, newMask.uid] };
        });
        setSuccessMessage('Mask created successfully');
      } else {
        setError(data.error || 'Failed to create mask');
      }
    } catch (err) {
      setError('Failed to create mask');
      console.error('Error creating mask:', err);
    }
  };

  const handleMaskUpdate = async (maskUid, maskType, colorHex) => {
    try {
      const response = await fetch(`/masks/${maskUid}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mask_type: maskType,
          color_hex: colorHex,
        }),
      });

      if (!response.ok) throw new Error('Failed to update mask');

      const data = await response.json();
      if (data.success) {
        setMasks(prev => prev.map(mask => mask.uid === maskUid ? { ...mask, mask_type: data.mask.mask_type, color: data.mask.color } : mask));
        setMasksByPatch(prev => ({
          ...prev,
          [selectedPatchUid]: (prev[selectedPatchUid] || []).map(mask => mask.uid === maskUid ? { ...mask, mask_type: data.mask.mask_type, color: data.mask.color } : mask)
        }));

        if (selectedMask?.uid === maskUid) {
          setSelectedMask(prev => ({ ...prev, mask_type: data.mask.mask_type, color: data.mask.color }));
        }

        setSuccessMessage('Mask updated successfully');
      } else {
        setError(data.error || 'Failed to update mask');
      }
    } catch (err) {
      setError('Failed to update mask');
      console.error('Error updating mask:', err);
    }
  };

  const handleMaskDelete = async (maskUid) => {
    try {
      const response = await fetch(`/masks/${maskUid}`, {
        method: 'DELETE',
      });

      if (!response.ok) throw new Error('Failed to delete mask');

      const data = await response.json();
      if (data.success) {
        setMasks(prev => prev.filter(mask => mask.uid !== maskUid));
        setMasksByPatch(prev => ({ ...prev, [selectedPatchUid]: (prev[selectedPatchUid] || []).filter(mask => mask.uid !== maskUid) }));
        setVisibleMaskIdsByPatch((prev) => {
          const cur = prev[selectedPatchUid] || [];
          return { ...prev, [selectedPatchUid]: cur.filter(id => id !== maskUid) };
        });

        if (selectedMask?.uid === maskUid) setSelectedMask(null);
        setSuccessMessage('Mask deleted successfully');
      } else {
        setError(data.error || 'Failed to delete mask');
      }
    } catch (err) {
      setError('Failed to delete mask');
      console.error('Error deleting mask:', err);
    }
  };

  // Multi-select actions
  const hideSelectedMasks = () => {
    if (!selectedPatchUid || selectedMaskIds.size === 0) return;

    setVisibleMaskIdsByPatch(prev => {
      const cur = prev[selectedPatchUid] || [];
      const curSet = new Set(cur);

      // true if at least one selected mask is currently hidden
      const anyHidden = [...selectedMaskIds].some(id => !curSet.has(id));

      let next;
      if (anyHidden) {
        // UNHIDE
        next = Array.from(new Set([...cur, ...selectedMaskIds]));
      } else {
        // HIDE
        next = cur.filter(id => !selectedMaskIds.has(id));
      }

      return { ...prev, [selectedPatchUid]: next };
    });

    // If the focused mask got hidden, clear focus
    if (selectedMask && selectedMaskIds.has(selectedMask.uid)) setSelectedMask(null);
  };

  const deleteSelectedMasks = async () => {
    if (selectedMaskIds.size === 0) return;
    const ids = [...selectedMaskIds];

    // fire DELETE calls in parallel; ignore individual failures for now
    await Promise.allSettled(
      ids.map((id) => fetch(`/masks/${id}`, { method: 'DELETE' }))
    );

    // prune from masks lists
    setMasks((prev) => prev.filter((m) => !selectedMaskIds.has(m.uid)));
    setMasksByPatch((prev) => ({
      ...prev,
      [selectedPatchUid]: (prev[selectedPatchUid] || []).filter((m) => !selectedMaskIds.has(m.uid)),
    }));
    // prune from visibility
    setVisibleMaskIdsByPatch((prev) => {
      const cur = prev[selectedPatchUid] || [];
      return { ...prev, [selectedPatchUid]: cur.filter((id) => !selectedMaskIds.has(id)) };
    });

    if (selectedMask && selectedMaskIds.has(selectedMask.uid)) setSelectedMask(null);

    setSelectedMaskIds(new Set());
    setSuccessMessage('Selected masks deleted');
  };

  // Toggle visibility for a mask
  const handleToggleMaskVisibility = (maskUid) => {
    setVisibleMaskIdsByPatch((prev) => {
      const cur = prev[selectedPatchUid] || [];
      const isVisible = cur.includes(maskUid);
      const next = isVisible ? cur.filter(id => id !== maskUid) : [...cur, maskUid];
      return { ...prev, [selectedPatchUid]: next };
    });
  };

  // Helper function to get all annotations for the current patch
  const getAllAnnotationsForPatch = () => {
    if (!masks || masks.length === 0) return [];

    const allAnnotations = [];
    masks.forEach(mask => {
      if (mask.annotations && Array.isArray(mask.annotations)) {
        allAnnotations.push(...mask.annotations);
      }
    });

    return allAnnotations;
  };

  // Handle save from canvas editor
  const handleCanvasSave = async (result) => {
    if (result.success) {
      setSuccessMessage(result.message || 'Annotations saved successfully');
      // Only refresh if explicitly requested (to avoid clearing the canvas)
      if (result.shouldRefetch) {
        await fetchMaskData();
      }
    } else {
      setError(result.error || 'Failed to save annotations');
    }
  };

  // Legacy annotation handlers (kept for backward compatibility if needed)
  const handleAnnotationCreate = async (maskUid, toolType, fabricObject) => {
    try {
      const response = await fetch(`/masks/${maskUid}/annotations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tool_type: toolType,
          fabric_object: fabricObject,
        }),
      });

      if (!response.ok) throw new Error('Failed to create annotation');

      const data = await response.json();
      if (data.success) {
        setMasks(prev => prev.map(mask => mask.uid === maskUid ? { ...mask, count: (mask.count || 0) + 1 } : mask));
        setMasksByPatch(prev => ({ ...prev, [selectedPatchUid]: (prev[selectedPatchUid] || []).map(mask => mask.uid === maskUid ? { ...mask, count: (mask.count || 0) + 1 } : mask) }));
        setSuccessMessage('Annotation created successfully');
        return data.annotation;
      } else {
        setError(data.error || 'Failed to create annotation');
        return null;
      }
    } catch (err) {
      setError('Failed to create annotation');
      console.error('Error creating annotation:', err);
      return null;
    }
  };

  const handleAnnotationDelete = async (annotationUid) => {
    try {
      const response = await fetch(`/annotations/${annotationUid}`, {
        method: 'DELETE',
      });

      if (!response.ok) throw new Error('Failed to delete annotation');

      const data = await response.json();
      if (data.success) {
        // Refresh masks to update counts for accuracy
        setMasksByPatch(prev => ({ ...prev, [selectedPatchUid]: undefined }));
        fetchMaskData();
        setSuccessMessage('Annotation deleted successfully');
      } else {
        setError(data.error || 'Failed to delete annotation');
      }
    } catch (err) {
      setError('Failed to delete annotation');
      console.error('Error deleting annotation:', err);
    }
  };

  // Zoom handlers
  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev + 25, 400));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev - 25, 25));
  };

  const handleRestoreZoom = () => {
    setZoom(100)
  }

  const handleExport = () => setExportOpen(true);

  // Close alert handlers
  const handleCloseError = () => setError('');
  const handleCloseSuccess = () => setSuccessMessage('');

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        Loading...
      </Box>
    );
  }

  return (
    <Box
      sx={{
        width: '100vw',
        height: '100vh',
        m: 0,
        p: 0,
        bgcolor: '#ECECEC',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top Menu */}
      <MenuOptions
        fileId={uid}
        maskCount={masks.length}
        onBack={handleBack}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onSave={() => setSuccessMessage('Use the Save button in the canvas toolbar')}
        onResetZoom = {handleRestoreZoom}
        onExport={handleExport}
        zoom={zoom}
      />

      {/* Main Content */}
      <Box sx={{ flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
        {/* Sidebar */}
        <Box
          sx={{
            flex: '0 0 33.33%',
            minWidth: 250,
            maxWidth: 400,
            bgcolor: '#F5F5F5',
            borderRight: '1px solid #E0E0E0',
            overflow: 'auto',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <Sidebar
            imageId={uid}
            masks={masks}
            selectedMask={selectedMask}
            onMaskSelect={handleMaskSelect}
            onMaskCreate={handleMaskCreate}
            onMaskUpdate={handleMaskUpdate}
            onMaskDelete={handleMaskDelete}
            visibleMaskIds={visibleMaskIdsByPatch[selectedPatchUid] || []}
            onToggleMaskVisibility={handleToggleMaskVisibility}
            selectedMaskIds={selectedMaskIds}
            onToggleMaskSelected={toggleMaskSelected}
            onSelectAll={selectAllMasks}
            onClearSelection={() => setSelectedMaskIds(new Set())}
            onHideSelected={hideSelectedMasks}
            onDeleteSelected={deleteSelectedMasks}
          />
        </Box>

        {/* Editor + Tabs */}
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            minHeight: 0,
            overflow: 'hidden',
            bgcolor: '#FFFFFF',
          }}
        >
          {/* Patch Tabs */}
          {patches.length > 0 && (
            <PatchTabs
              patches={patches}
              selectedPatchIndex={Math.max(0, patches.findIndex(p => p.uid === selectedPatchUid))}
              onChange={(idx) => setSelectedPatchUid(patches[idx]?.uid || null)}
            />
          )}

          {/* Canvas Editor */}
          <Box sx={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            <CanvasEditor
              ref={canvasRef}
              key={`${selectedPatchUid || uid}`} // only rerender on when patch changes
              imageId={selectedPatchUid || uid}
              imageUrl={(selectedPatchUid && patches.length) ? `http://127.0.0.1:5050/patches/${selectedPatchUid}/image` : `http://127.0.0.1:5050/images/converted/${uid}`}
              selectedMask={selectedMask}
              initialAnnotations={getAllAnnotationsForPatch()}
              masks={masks}
              visibleMaskIds={(visibleMaskIdsByPatch[selectedPatchUid] || [])}
              onSave={handleCanvasSave}
              onAnnotationChange={(change) => {
                if (change.type === 'bulk' && change.counts) {
                  // Update mask counts in the main masks state
                  setMasks(prev => prev.map(mask => ({
                    ...mask,
                    count: change.counts[mask.uid] !== undefined ? change.counts[mask.uid] : mask.count
                  })));
                  // Update mask counts in the per-patch cache
                  setMasksByPatch(prev => ({
                    ...prev,
                    [selectedPatchUid]: (prev[selectedPatchUid] || []).map(mask => ({
                      ...mask,
                      count: change.counts[mask.uid] !== undefined ? change.counts[mask.uid] : mask.count
                    }))
                  }));
                } 
                else if (change.type === 'add') {
                  setMasks(prev => prev.map(mask => 
                    mask.uid === change.maskUid ? { ...mask, count: (mask.count || 0) + 1 } : mask
                  ));
                  setMasksByPatch(prev => ({
                    ...prev,
                    [selectedPatchUid]: (prev[selectedPatchUid] || []).map(mask =>
                      mask.uid === change.maskUid ? { ...mask, count: (mask.count || 0) + 1 } : mask
                    )
                  }));
                } 
                else if (change.type === 'delete') {
                  setMasks(prev => prev.map(mask =>
                    mask.uid === change.maskUid ? { ...mask, count: Math.max(0, (mask.count || 0) - 1) } : mask
                  ));
                  setMasksByPatch(prev => ({
                    ...prev,
                    [selectedPatchUid]: (prev[selectedPatchUid] || []).map(mask =>
                      mask.uid === change.maskUid ? { ...mask, count: Math.max(0, (mask.count || 0) - 1) } : mask
                    )
                  }));
                }
              }}
              zoom={zoom}
            />
          </Box>
        </Box>
      </Box>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        masks={masks}
        defaultFilename={selectedPatchUid ? `patch_${selectedPatchUid}` : `image_${uid}`}
        canvasRef={canvasRef}
        currentPatchUid={selectedPatchUid}
      />

      {/* Error / Success Messages */}
      <Snackbar open={!!error} autoHideDuration={6000} onClose={handleCloseError}>
        <Alert onClose={handleCloseError} severity="error" sx={{ width: '100%' }}>
          {error}
        </Alert>
      </Snackbar>

      <Snackbar open={!!successMessage} autoHideDuration={3000} onClose={handleCloseSuccess}>
        <Alert onClose={handleCloseSuccess} severity="success" sx={{ width: '100%' }}>
          {successMessage}
        </Alert>
      </Snackbar>

    </Box>
  );
}
