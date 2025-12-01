import React, { useEffect, useRef, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import * as fabric from 'fabric';
import {
  Box,
  Paper,
  IconButton,
  ToggleButtonGroup,
  ToggleButton,
  Slider,
  Typography,
  Button,
  Chip
} from '@mui/material';
import {
  Gesture as FreehandIcon,
  CropLandscape as RectangleIcon,
  RadioButtonUnchecked as EllipseIcon,
  PanTool as PanIcon,
  Delete as DeleteIcon,
  Save as SaveIcon,
  CleaningServices as EraserIcon,
  Undo as UndoIcon,
  Clear as ClearIcon
} from '@mui/icons-material';

const TOOLS = {
  PAN: 'pan',
  FREEHAND: 'freehand',
  RECTANGLE: 'rectangle',
  ELLIPSE: 'ellipse',
  // DELETE: 'delete',
  ERASER: 'eraser'
};

const MASK_FILL_ALPHA = 0.2;

const hexToRgb = (hex) => {
  if (!hex) return null;
  let normalized = hex.replace('#', '').trim();

  if (normalized.length === 3) {
    normalized = normalized.split('').map(char => char + char).join('');
  }

  if (normalized.length !== 6 || /[^0-9a-f]/i.test(normalized)) return null;

  const intVal = parseInt(normalized, 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255
  };
};

const parseRgbString = (colorString) => {
  if (!colorString) return null;
  const match = colorString.trim().match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:\d*\.?\d+))?\s*\)$/i);
  if (!match) return null;

  return {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3])
  };
};

const getMaskFillColor = (color, alpha = MASK_FILL_ALPHA) => {
  if (!color) return null;

  const trimmed = color.trim();
  let rgb = null;

  if (trimmed.startsWith('#')) {
    rgb = hexToRgb(trimmed);
  } else if (trimmed.toLowerCase().startsWith('rgb')) {
    rgb = parseRgbString(trimmed);
  }

  if (!rgb) return null;

  const { r, g, b } = rgb;
  const clamp = (value) => Math.min(255, Math.max(0, value));

  return `rgba(${clamp(r)}, ${clamp(g)}, ${clamp(b)}, ${alpha})`;
};

/**
 * Redesigned CanvasEditor with true patch-centric architecture
 * 
 * Key principles:
 * - Canvas maintains ALL annotations for the patch persistently
 * - Only visibility changes when switching masks, never the data
 * - Save operations only update backend, never clear canvas
 * - All state is patch-global, completely independent of selected mask
 */
const CanvasEditor = forwardRef(function CanvasEditor({
  imageId,
  imageUrl,
  selectedMask = null,
  masks = [],
  visibleMaskIds = [],
  onSave = () => { },
  onAnnotationChange = () => { },
  zoom = 100,
  initialAnnotations = [] // All annotations for this patch
}, ref) {
  // Refs
  const canvasRef = useRef(null);
  const fabricCanvasRef = useRef(null);
  const backgroundImageRef = useRef(null);

  // State
  const [activeTool, setActiveTool] = useState(TOOLS.PAN);
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [actionStack, setActionStack] = useState([]);

  // PATCH-GLOBAL STATE - completely independent of selected mask
  const [patchState, setPatchState] = useState({
    savedAnnotations: [],      // Annotations that exist in backend
    newAnnotations: [],        // New annotations not yet saved  
    deletedAnnotationIds: [],  // IDs of saved annotations marked for deletion
    hasUnsavedChanges: false
  });

  // Track if we've initialized from props to avoid re-initialization
  const [isInitialized, setIsInitialized] = useState(false);

  useImperativeHandle(ref, () => ({
    exportCanvas: (selectedMaskIds = [], format = 'png', quality = 1.0) => exportCanvasWithMasks(selectedMaskIds, format, quality),
    generatePreview: (selectedMaskIds = []) => generatePreviewThumbnail(selectedMaskIds)
  }), []);


  const getImageBoundsDataURL = (canvas, format = 'png', quality = 1.0, multiplier = 1, useFullImage = false) => {
    const backgroundImg = backgroundImageRef.current;

    if (!backgroundImg) {
      // Fallback to full canvas if no background image
      return canvas.toDataURL({
        format: format,
        quality: quality,
        multiplier: multiplier
      });
    }

    // Store current viewport transform
    const currentVpt = canvas.viewportTransform.slice();

    try {
      // Temporarily reset viewport transform to get true object positions
      canvas.viewportTransform = [1, 0, 0, 1, 0, 0];
      canvas.renderAll();

      if (useFullImage) {
        // For full image export, get the actual bounding box of the background image
        const boundingRect = backgroundImg.getBoundingRect();

        console.log('Full image export bounds:', {
          boundingRect,
          originalDimensions: { width: backgroundImg.width, height: backgroundImg.height },
          scale: { x: backgroundImg.scaleX, y: backgroundImg.scaleY },
          position: { left: backgroundImg.left, top: backgroundImg.top }
        });

        return canvas.toDataURL({
          format: format,
          quality: quality,
          multiplier: multiplier,
          left: boundingRect.left,
          top: boundingRect.top,
          width: boundingRect.width,
          height: boundingRect.height
        });
      } else {
        // Always export the full background image bounds, regardless of current viewport
        const imgLeft = backgroundImg.left;
        const imgTop = backgroundImg.top;
        const imgWidth = backgroundImg.width * backgroundImg.scaleX;
        const imgHeight = backgroundImg.height * backgroundImg.scaleY;

        console.log('Exporting image bounds:', {
          left: imgLeft,
          top: imgTop,
          width: imgWidth,
          height: imgHeight,
          originalImageSize: { width: backgroundImg.width, height: backgroundImg.height },
          scale: { x: backgroundImg.scaleX, y: backgroundImg.scaleY }
        });

        return canvas.toDataURL({
          format: format,
          quality: quality,
          multiplier: multiplier,
          left: imgLeft,
          top: imgTop,
          width: imgWidth,
          height: imgHeight
        });
      }
    } finally {
      // Restore original viewport transform
      canvas.viewportTransform = currentVpt;
      canvas.renderAll();
    }
  };

  const exportCanvasWithMasks = useCallback((selectedMaskIds = [], format = 'png', quality = 1.0) => {
    return new Promise((resolve, reject) => {
      try {
        if (!fabricCanvasRef.current) {
          console.error('Canvas not initialized');
          reject(new Error('Canvas not initialized'));
          return;
        }

        const canvas = fabricCanvasRef.current;

        // Store current visibility of all annotations
        const allAnnotations = canvas.getObjects().filter(obj => obj.annotationId);
        const originalVisibility = {};

        // Set visibility based on selected masks
        allAnnotations.forEach(obj => {
          originalVisibility[obj.annotationId] = obj.visible;
          const maskUid = obj.maskId;
          const shouldBeVisible = selectedMaskIds.length === 0 || selectedMaskIds.includes(maskUid);
          obj.set('visible', shouldBeVisible);
        });

        // Re-render canvas with new visibility
        canvas.renderAll();

        // Use the existing getImageBoundsDataURL function
        const dataUrl = getImageBoundsDataURL(canvas, format, quality, 2);

        // Restore original visibility
        allAnnotations.forEach(obj => {
          const annotationUid = obj.annotationId;
          obj.set('visible', originalVisibility[annotationUid]);
        });

        canvas.renderAll();

        console.log('Export completed successfully');
        resolve(dataUrl);

      } catch (error) {
        console.error('Export failed:', error);
        reject(error);
      }
    });
  }, []);

  const generatePreviewThumbnail = useCallback((selectedMaskIds = []) => {
    if (!fabricCanvasRef.current) return null;

    const canvas = fabricCanvasRef.current;
    const allObjects = canvas.getObjects().filter(obj => obj.annotationId);

    // Store current visibility and set preview visibility
    const originalVisibility = {};
    allObjects.forEach(obj => {
      originalVisibility[obj.annotationId] = obj.visible;
      const maskUid = obj.maskId;
      obj.set('visible', selectedMaskIds.length === 0 || selectedMaskIds.includes(maskUid));
    });

    canvas.renderAll();

    // Generate small preview using image bounds
    const previewUrl = getImageBoundsDataURL(canvas, 'png', 0.8, 0.3);

    // Restore original visibility
    allObjects.forEach(obj => {
      const annotationUid = obj.annotationId;
      obj.set('visible', originalVisibility[annotationUid]);
    });
    canvas.renderAll();

    return previewUrl;
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = new fabric.Canvas(canvasRef.current, {
      width: 800,
      height: 600,
      backgroundColor: '#f5f5f5',
      selection: false,
      preserveObjectStacking: true
    });

    fabricCanvasRef.current = canvas;

    return () => {
      canvas.dispose();
      fabricCanvasRef.current = null;
    };
  }, []);

  /**
   * Load background image
   */
  useEffect(() => {
    if (!fabricCanvasRef.current || !imageUrl) return;

    const canvas = fabricCanvasRef.current;

    // Clear existing background
    if (backgroundImageRef.current) {
      canvas.remove(backgroundImageRef.current);
      backgroundImageRef.current = null;
    }

    const imgElement = new Image();
    imgElement.crossOrigin = 'anonymous';

    imgElement.onload = () => {
      const fabricImg = new fabric.Image(imgElement);

      // Scale to fit canvas
      const canvasWidth = canvas.getWidth();
      const canvasHeight = canvas.getHeight();
      const scale = Math.min(canvasWidth / fabricImg.width, canvasHeight / fabricImg.height);

      fabricImg.set({
        scaleX: scale,
        scaleY: scale,
        left: (canvasWidth - fabricImg.width * scale) / 2,
        top: (canvasHeight - fabricImg.height * scale) / 2,
        selectable: false,
        evented: false,
        isBackground: true
      });

      canvas.add(fabricImg);
      canvas.sendToBack(fabricImg);

      canvas.renderAll();

      backgroundImageRef.current = fabricImg;
    };

    imgElement.onerror = (error) => {
      console.error('Failed to load image:', imageUrl, error);
    };

    imgElement.src = imageUrl;
  }, [imageUrl]);

  /**
   * Initialize patch state from props - only once per patch/image
   */
  useEffect(() => {
    if (!isInitialized && initialAnnotations) {
      setPatchState({
        savedAnnotations: initialAnnotations || [],
        newAnnotations: [],
        deletedAnnotationIds: [],
        hasUnsavedChanges: false
      });
      setIsInitialized(true);
    }
  }, [initialAnnotations, imageId, isInitialized]);

  /**
   * Reset initialization when image changes
   */
  useEffect(() => {
    setIsInitialized(false);
  }, [imageId, initialAnnotations.length]);

  /**
   * Get all annotations that should exist (saved + new - deleted)
   */
  const getAllActiveAnnotations = useCallback(() => {
    const activeAnnotations = patchState.savedAnnotations.filter(
      ann => !patchState.deletedAnnotationIds.includes(ann.uid)
    );
    return [...activeAnnotations, ...patchState.newAnnotations];
  }, [patchState]);

  /**
   * Initial render of all annotations - only when patch state changes
   */
  useEffect(() => {
    if (!isInitialized) return;
    renderAllAnnotations();
  }, [patchState, isInitialized]);

  /**
   * Render all annotations on canvas - complete re-render
   */
  const renderAllAnnotations = useCallback(async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    console.log('Rendering all annotations for patch:', imageId);

    // Remove all existing annotation objects (keep background)
    const objectsToRemove = canvas.getObjects().filter(obj =>
      obj !== backgroundImageRef.current && !obj.isBackground
    );
    objectsToRemove.forEach(obj => canvas.remove(obj));

    // Render all active annotations
    const allAnnotations = getAllActiveAnnotations();
    console.log('Total annotations to render:', allAnnotations.length);

    for (const annotation of allAnnotations) {
      try {
        const objects = await fabric.util.enlivenObjects([annotation.fabric_object]);
        objects.forEach(obj => {
          obj.set({
            selectable: false,
            evented: false,
            visible: true, // Always visible initially, visibility controlled separately
            annotationId: annotation.uid,
            maskId: annotation.mask_uid,
            drawingTool: annotation.tool_type
          });

          canvas.add(obj);
        });
      } catch (error) {
        console.error('Error rendering annotation:', annotation.uid, error);
      }
    }

    canvas.renderAll();
    // Update visibility after rendering
    updateAnnotationVisibility();
    updateAnnotations();
  }, [getAllActiveAnnotations, imageId]);

  /**
   * Update visibility of annotations based on visible masks
   */
  const updateAnnotationVisibility = useCallback(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    canvas.forEachObject(obj => {
      if (obj === backgroundImageRef.current || obj.isBackground) return;

      if (obj.maskId) {
        const shouldBeVisible = visibleMaskIds.includes(obj.maskId);
        obj.set({ visible: shouldBeVisible });
      }
    });

    canvas.renderAll();
  }, [visibleMaskIds]);

  /**
   * Update visibility when visible masks change - NO re-rendering
   */
  useEffect(() => {
    updateAnnotationVisibility();
  }, [updateAnnotationVisibility]);

  /**
   * Update zoom
   */
  useEffect(() => {
    if (!fabricCanvasRef.current) return;

    const canvas = fabricCanvasRef.current;
    const zoomLevel = zoom / 100;
    const center = canvas.getCenter();
    canvas.zoomToPoint(new fabric.Point(center.left, center.top), zoomLevel);
    canvas.renderAll();
  }, [zoom]);

  /**
   * Setup canvas event handlers
   */
  useEffect(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    // Configure canvas for current tool
    canvas.isDrawingMode = activeTool === TOOLS.FREEHAND && selectedMask && visibleMaskIds.includes(selectedMask.uid);

    if (canvas.isDrawingMode) {
      if (!canvas.freeDrawingBrush) {
        canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
      }
      canvas.freeDrawingBrush.width = strokeWidth;
      canvas.freeDrawingBrush.color = selectedMask?.color || '#000000';
    }

    // Update object selectability
    canvas.selection = activeTool === TOOLS.PAN;
    canvas.forEachObject(obj => {
      if (obj === backgroundImageRef.current || obj.isBackground) {
        obj.selectable = false;
        obj.evented = false;
        return;
      }

      const canSelect = activeTool === TOOLS.PAN &&
        selectedMask &&
        obj.maskId === selectedMask.uid &&
        visibleMaskIds.includes(selectedMask.uid);

      obj.selectable = canSelect;
      obj.evented = canSelect;
    });

    // Local variables for drawing state
    let isDown = false;
    let startPoint = null;
    let drawingObject = null;

    const handleMouseDown = (opt) => {
      if (activeTool === TOOLS.FREEHAND) return;

      const pointer = canvas.getPointer(opt.e);
      isDown = true;
      startPoint = pointer;

      if (activeTool === TOOLS.ERASER) {
        // Start drawing the eraser circle at the current mouse position
        startEraserCircle(pointer);
        return;
      }

      if (activeTool === TOOLS.PAN) {
        canvas.isDragging = true;
        canvas.selection = false;
        canvas.lastPosX = opt.e.clientX;
        canvas.lastPosY = opt.e.clientY;
        return;
      }

      // Shape drawing tools
      if ((activeTool === TOOLS.RECTANGLE || activeTool === TOOLS.ELLIPSE) &&
        selectedMask && visibleMaskIds.includes(selectedMask.uid)) {
        // Start drawing shape
        console.log('Starting shape draw:', activeTool);
      }
    };

    const handleMouseMove = (opt) => {
      if (activeTool === TOOLS.FREEHAND || !isDown) return;

      const pointer = canvas.getPointer(opt.e);

      if (activeTool === TOOLS.PAN && canvas.isDragging) {
        const vpt = canvas.viewportTransform;
        vpt[4] += opt.e.clientX - canvas.lastPosX;
        vpt[5] += opt.e.clientY - canvas.lastPosY;
        canvas.requestRenderAll();
        canvas.lastPosX = opt.e.clientX;
        canvas.lastPosY = opt.e.clientY;
        return;
      }

      if (activeTool === TOOLS.ERASER) {
        // Move the eraser circle around with the mouse
        moveEraserCircle(pointer);
        return;
      }

      // Shape drawing
      if ((activeTool === TOOLS.RECTANGLE || activeTool === TOOLS.ELLIPSE) &&
        startPoint && selectedMask && visibleMaskIds.includes(selectedMask.uid)) {

        // Remove previous preview
        if (drawingObject) {
          canvas.remove(drawingObject);
          drawingObject = null;
        }

        // Create new preview shape
        if (activeTool === TOOLS.RECTANGLE) {
          const width = Math.abs(pointer.x - startPoint.x);
          const height = Math.abs(pointer.y - startPoint.y);

          drawingObject = new fabric.Rect({
            left: Math.min(startPoint.x, pointer.x),
            top: Math.min(startPoint.y, pointer.y),
            width,
            height,
            stroke: selectedMask.color,
            strokeWidth: strokeWidth,
            fill: getMaskFillColor(selectedMask.color) || 'transparent',
            selectable: false,
            evented: false
          });
        } else if (activeTool === TOOLS.ELLIPSE) {
          const rx = Math.abs(pointer.x - startPoint.x) / 2;
          const ry = Math.abs(pointer.y - startPoint.y) / 2;

          drawingObject = new fabric.Ellipse({
            left: Math.min(startPoint.x, pointer.x) + rx,
            top: Math.min(startPoint.y, pointer.y) + ry,
            rx,
            ry,
            stroke: selectedMask.color,
            strokeWidth: strokeWidth,
            fill: getMaskFillColor(selectedMask.color) || 'transparent',
            selectable: false,
            evented: false,
            originX: 'center',
            originY: 'center'
          });
        }

        if (drawingObject) {
          canvas.add(drawingObject);
          canvas.renderAll();
        }
      }
    };

    const handleMouseUp = () => {
      if (activeTool === TOOLS.FREEHAND) return;

      isDown = false;

      if (activeTool === TOOLS.PAN) {
        canvas.isDragging = false;
        canvas.selection = true;
        return;
      }

      // Stop the eraser tool and clear the circle when the mouse is released
      if (activeTool === TOOLS.ERASER) {
        clearEraserCircle();
      }


      // Finalize shape drawing
      if ((activeTool === TOOLS.RECTANGLE || activeTool === TOOLS.ELLIPSE) &&
        drawingObject && selectedMask) {

        console.log('Finalizing shape:', activeTool);

        // Set final properties
        drawingObject.set({
          fill: getMaskFillColor(selectedMask.color) || drawingObject.fill || 'transparent',
          annotationId: generateId(),
          maskId: selectedMask.uid,
          drawingTool: activeTool
        });

        // Add to annotations
        addAnnotation(activeTool, drawingObject.toObject());
      }

      // Reset drawing state
      startPoint = null;
      drawingObject = null;
    };

    const handleDeleteAtPoint = (pointer) => {
      if (!selectedMask || !visibleMaskIds.includes(selectedMask.uid)) return;

      const objects = canvas.getObjects().reverse();
      for (const obj of objects) {
        if (obj === backgroundImageRef.current || obj.isBackground) continue;
        if (obj.maskId !== selectedMask.uid || !obj.visible) continue;

        const point = new fabric.Point(pointer.x, pointer.y);
        if (obj.containsPoint && obj.containsPoint(point)) {
          canvas.remove(obj);
          if (obj.annotationId) {
            removeAnnotation(obj.annotationId);
          }
          canvas.renderAll();
          break;
        }
      }
    };

    const handlePathCreated = (opt) => {
      if (activeTool === TOOLS.FREEHAND && selectedMask && visibleMaskIds.includes(selectedMask.uid)) {
        const path = opt.path;
        path.set({
          selectable: false,
          evented: false,
          fill: getMaskFillColor(selectedMask.color) || path.fill || 'transparent',
          annotationId: generateId(),
          maskId: selectedMask.uid,
          drawingTool: TOOLS.FREEHAND
        });

        addAnnotation(TOOLS.FREEHAND, path.toObject());
      }
    };

    // Add event listeners
    canvas.on('mouse:down', handleMouseDown);
    canvas.on('mouse:move', handleMouseMove);
    canvas.on('mouse:up', handleMouseUp);
    canvas.on('path:created', handlePathCreated);

    return () => {
      canvas.off('mouse:down', handleMouseDown);
      canvas.off('mouse:move', handleMouseMove);
      canvas.off('mouse:up', handleMouseUp);
      canvas.off('path:created', handlePathCreated);
    };
  }, [activeTool, selectedMask, visibleMaskIds, strokeWidth]);

  /**
   * Generate unique ID for new annotations
   */
  const generateId = () => {
    return 'temp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  };

  let eraserCircle = null;

  const startEraserCircle = (pointer) => {
    const canvas = fabricCanvasRef.current;

    // Create a circle that represents the eraser tool
    eraserCircle = new fabric.Circle({
      radius: 30, // size of the eraser
      left: pointer.x,
      top: pointer.y,
      fill: 'rgba(0, 0, 0, 0.2)', // semi-transparent black for visibility
      selectable: false,
      evented: false,
      originX: 'center',
      originY: 'center',
    });

    canvas.add(eraserCircle);
    canvas.renderAll();
  };

  const moveEraserCircle = (pointer) => {
    const canvas = fabricCanvasRef.current;

    // Move the eraser circle to follow the mouse
    if (eraserCircle) {
      eraserCircle.set({
        left: pointer.x,
        top: pointer.y,
      });

      // Check if the circle overlaps with any annotation and remove them
      checkAndEraseAnnotations(pointer);

      canvas.renderAll();
    }
  };

  const checkAndEraseAnnotations = (pointer) => {
    const canvas = fabricCanvasRef.current;
    const objects = canvas.getObjects().reverse();

    for (const obj of objects) {
      if (obj === backgroundImageRef.current || obj.isBackground) continue;

      const point = new fabric.Point(pointer.x, pointer.y);

      // Check if the annotation is within the eraser circle's range
      if (obj.maskId && obj.containsPoint && obj.containsPoint(point)) {
        // If annotation is inside the circle, remove it
        canvas.remove(obj);
        if (obj.annotationId) {
          removeAnnotation(obj.annotationId); // Update state and backend
        }
      }
    }
  };


  const clearEraserCircle = () => {
    const canvas = fabricCanvasRef.current;

    if (eraserCircle) {
      canvas.remove(eraserCircle); // Remove the eraser circle
      eraserCircle = null; // Reset the reference
      canvas.renderAll();
    }
  };




  /**
   * Add new annotation to patch state
   */
  const addAnnotation = (toolType, fabricObject) => {
    if (!selectedMask) return;

    const newAnnotation = {
      uid: generateId(),
      mask_uid: selectedMask.uid,
      tool_type: toolType,
      fabric_object: fabricObject,
      isNew: true
    };

    setActionStack(prev => [...prev, { type: 'add', annotation: newAnnotation }]);

    setPatchState(prev => ({
      ...prev,
      newAnnotations: [...prev.newAnnotations, newAnnotation],
      hasUnsavedChanges: true
    }));

    // Add to canvas immediately without re-rendering everything
    addAnnotationToCanvas(newAnnotation);
  };

  /**
   * Add single annotation to canvas
   */
  const addAnnotationToCanvas = async (annotation) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    try {
      const objects = await fabric.util.enlivenObjects([annotation.fabric_object]);
      const mask = masks.find(m => m.uid === annotation.mask_uid);
      const strokeColor = mask?.color;
      const fillColor = strokeColor ? getMaskFillColor(strokeColor) : null;
      const fillSupportedTypes = new Set(['path', 'polyline', 'polygon', 'rect', 'ellipse']);

      objects.forEach(obj => {
        const baseProps = {
          selectable: false,
          evented: false,
          visible: visibleMaskIds.includes(annotation.mask_uid),
          annotationId: annotation.uid,
          maskId: annotation.mask_uid,
          drawingTool: annotation.tool_type
        };

        if (strokeColor) {
          baseProps.stroke = strokeColor;
        }

        if (fillSupportedTypes.has(obj.type) && strokeColor && fillColor) {
          baseProps.fill = fillColor;
        }

        obj.set(baseProps);

        canvas.add(obj);
      });
      canvas.renderAll();
    } catch (error) {
      console.error('Error adding annotation to canvas:', error);
    }
  };

  /**
   * Remove annotation from patch state
   */
  const removeAnnotation = (annotationId) => {
    setPatchState(prev => {
      // Search in newAnnotations first
      const newIdx = prev.newAnnotations.findIndex(ann => ann.uid === annotationId);
      if (newIdx !== -1) {
        const annotation = prev.newAnnotations[newIdx];
        // Track "erase" action for undo
        setActionStack(previous => [
          ...previous,
          { type: 'erase', annotation, index: newIdx }
        ]);
        return {
          ...prev,
          newAnnotations: prev.newAnnotations.filter(ann => ann.uid !== annotationId),
          hasUnsavedChanges: true
        };
      }
      // Otherwise, it's an existing/saved annotation
      const savedIdx = prev.savedAnnotations.findIndex(ann => ann.uid === annotationId);
      if (savedIdx !== -1) {
        const annotation = prev.savedAnnotations[savedIdx];
        setActionStack(previous => [
          ...previous,
          { type: 'erase', annotation, index: savedIdx, isSaved: true }
        ]);
        return {
          ...prev,
          deletedAnnotationIds: [...prev.deletedAnnotationIds, annotationId],
          hasUnsavedChanges: true
        };
      }
      // fallback: do nothing
      return prev;
    });

    // Remove the annotation from the canvas
    removeAnnotationFromCanvas(annotationId);
  };

  /**
   * Remove single annotation from canvas
   */
  const removeAnnotationFromCanvas = (annotationId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const objectsToRemove = canvas.getObjects().filter(obj =>
      obj.annotationId === annotationId
    );

    objectsToRemove.forEach(obj => canvas.remove(obj));
    canvas.renderAll();
  };

  //updates mask colours
  const updateAnnotations = useCallback(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const maskMap = {};
    masks.forEach(m => {
      if (m.uid && m.color) maskMap[m.uid] = m.color;
    });

    const fillSupportedTypes = new Set(['path', 'polyline', 'polygon', 'rect', 'ellipse']);

    canvas.getObjects().forEach(obj => {
      if (obj.maskId && maskMap[obj.maskId]) {
        const strokeColor = maskMap[obj.maskId];
        const fillColor = getMaskFillColor(strokeColor);
        const updates = {};

        if (strokeColor) {
          updates.stroke = strokeColor;
        }

        if (fillSupportedTypes.has(obj.type) && fillColor) {
          updates.fill = fillColor;
        }

        if (Object.keys(updates).length > 0) {
          obj.set(updates);
        }
      }
    });

    canvas.renderAll();
  }, [masks]);

  //for colour changes
  useEffect(() => {
    updateAnnotations();
  }, [updateAnnotations]);

  /**
   * Save all changes to backend - NO canvas manipulation
   */
  const handleSave = async () => {
    try {
      console.log('Saving patch state:', patchState);
      const countsAfterSave = {};

      // First, delete annotations that were marked for deletion
      for (const annotationId of patchState.deletedAnnotationIds) {
        try {
          const response = await fetch(`/annotations/${annotationId}`, {
            method: 'DELETE',
          });

          if (!response.ok) {
            console.error(`Failed to delete annotation ${annotationId}`);
          }
        } catch (error) {
          console.error(`Error deleting annotation ${annotationId}:`, error);
        }
      }

      // Then, save new annotations
      const savedAnnotations = [];
      for (const annotation of patchState.newAnnotations) {
        try {
          const response = await fetch(`/masks/${annotation.mask_uid}/annotations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tool_type: annotation.tool_type,
              fabric_object: annotation.fabric_object
            })
          });

          if (!response.ok) {
            throw new Error(`Failed to create annotation for mask ${annotation.mask_uid}`);
          }

          const data = await response.json();
          if (data.success) {
            // Update the annotation with the real ID from backend
            savedAnnotations.push({
              ...annotation,
              uid: data.annotation.uid,
              isNew: false
            });

            // Update the canvas object with the real ID
            const canvas = fabricCanvasRef.current;
            if (canvas) {
              const canvasObj = canvas.getObjects().find(obj => obj.annotationId === annotation.uid);
              if (canvasObj) {
                canvasObj.set({ annotationId: data.annotation.uid });
              }
            }
          }
        } catch (error) {
          console.error('Error saving annotation:', error);
          throw error;
        }
      }

      // Update state: move new annotations to saved annotations
      setPatchState(prev => ({
        savedAnnotations: [
          ...prev.savedAnnotations.filter(ann => !prev.deletedAnnotationIds.includes(ann.uid)),
          ...savedAnnotations
        ],
        newAnnotations: [],
        deletedAnnotationIds: [],
        hasUnsavedChanges: false
      }));

      setActionStack([]);
      masks.forEach(mask => {
        const savedCount = patchState.savedAnnotations.filter(ann =>
          ann.mask_uid === mask.uid &&
          !patchState.deletedAnnotationIds.includes(ann.uid)
        ).length;
        const newlySavedCount = savedAnnotations.filter(ann => ann.mask_uid === mask.uid).length;
        countsAfterSave[mask.uid] = savedCount + newlySavedCount;
      });

      onAnnotationChange({
        type: 'bulk',
        counts: countsAfterSave
      });

      onSave?.({ success: true, message: 'All annotations saved successfully', shouldRefetch: false });
    } catch (error) {
      console.error('Error saving annotations:', error);
      onSave?.({ success: false, error: 'Failed to save annotations' });
    }
  };

  /**
   * Handle tool change
   */
  const handleToolChange = (event, newTool) => {
    if (newTool !== null) {
      setActiveTool(newTool);
    }
  };

  /**
   * Check if drawing tools should be disabled
   */
  const isDrawingDisabled = !selectedMask || !visibleMaskIds.includes(selectedMask?.uid);

  /**
   * Get appropriate cursor for current tool
   */
  const getCursor = () => {
    switch (activeTool) {
      case TOOLS.PAN:
        return 'grab';
      case TOOLS.DELETE:
        return 'pointer';
      default:
        return 'crosshair';
    }
  };

  /**
   * Undo functionality
   */
  const handleUndo = () => {
    if (actionStack.length === 0) return;

    const lastAction = actionStack[actionStack.length - 1];

    if (lastAction.type === 'add') {
      // Remove from state and canvas
      const { annotation } = lastAction;
      removeAnnotationFromCanvas(annotation.uid);
      setPatchState(prev => ({
        ...prev,
        newAnnotations: prev.newAnnotations.filter(ann => ann.uid !== annotation.uid),
        hasUnsavedChanges: true
      }));
    } else if (lastAction.type === 'erase') {
      const { annotation, index, isSaved } = lastAction;
      addAnnotationToCanvas(annotation);
      setPatchState(prev => {
        if (isSaved) {
          // Remove from deletedAnnotationIds—restore the annotation
          return {
            ...prev,
            deletedAnnotationIds: prev.deletedAnnotationIds.filter(id => id !== annotation.uid),
            hasUnsavedChanges: true
          };
        } else {
          // Restore to newAnnotations at index
          return {
            ...prev,
            newAnnotations: [
              ...prev.newAnnotations.slice(0, index),
              annotation,
              ...prev.newAnnotations.slice(index)
            ],
            hasUnsavedChanges: true
          };
        }
      });
    }

    // Pop the last action
    setActionStack(prev => prev.slice(0, -1));
  };


  /**
   * Clear all new annotations
   */
  const handleClearNew = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    // Remove all new annotation objects from canvas
    patchState.newAnnotations.forEach(annotation => {
      const canvasObj = canvas.getObjects().find(obj => obj.annotationId === annotation.uid);
      if (canvasObj) {
        canvas.remove(canvasObj);
      }
    });
    canvas.renderAll();

    // Clear new annotations from state
    setPatchState(prev => ({
      ...prev,
      newAnnotations: [],
      hasUnsavedChanges: prev.deletedAnnotationIds.length > 0
    }));
  };

  /**
   * Delete selected objects from canvas
   */
  const handleDeleteSelected = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const activeObjects = canvas.getActiveObjects();
    if (activeObjects.length === 0) return;

    activeObjects.forEach(obj => {
      if (obj === backgroundImageRef.current || obj.isBackground) return;

      canvas.remove(obj);

      if (obj.annotationId) {
        // Check if it's a new annotation or saved annotation
        const isNewAnnotation = patchState.newAnnotations.some(ann => ann.uid === obj.annotationId);

        if (isNewAnnotation) {
          // Remove from new annotations
          setPatchState(prev => ({
            ...prev,
            newAnnotations: prev.newAnnotations.filter(ann => ann.uid !== obj.annotationId),
            hasUnsavedChanges: prev.newAnnotations.length > 1 || prev.deletedAnnotationIds.length > 0
          }));
        } else {
          // Mark saved annotation for deletion
          setPatchState(prev => ({
            ...prev,
            deletedAnnotationIds: [...prev.deletedAnnotationIds, obj.annotationId],
            hasUnsavedChanges: true
          }));
        }
      }
    });

    canvas.discardActiveObject();
    canvas.renderAll();
  };

  return (
    <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      <Paper
        elevation={1}
        sx={{
          p: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          flexShrink: 0,
          borderRadius: 0,
          borderBottom: '1px solid #e0e0e0'
        }}
      >
        {/* Drawing Tools */}
        <ToggleButtonGroup
          value={activeTool}
          exclusive
          onChange={handleToolChange}
          size="small"
        >
          <ToggleButton value={TOOLS.PAN} aria-label="pan">
            <PanIcon />
          </ToggleButton>
          <ToggleButton
            value={TOOLS.FREEHAND}
            aria-label="freehand"
            disabled={isDrawingDisabled}
          >
            <FreehandIcon />
          </ToggleButton>
          <ToggleButton
            value={TOOLS.RECTANGLE}
            aria-label="rectangle"
            disabled={isDrawingDisabled}
          >
            <RectangleIcon />
          </ToggleButton>
          <ToggleButton
            value={TOOLS.ELLIPSE}
            aria-label="ellipse"
            disabled={isDrawingDisabled}
          >
            <EllipseIcon />
          </ToggleButton>
          {/* <ToggleButton
            value={TOOLS.DELETE}
            aria-label="delete"
            disabled={isDrawingDisabled}
          >
            <DeleteIcon />
          </ToggleButton> */}

          <ToggleButton
            value={TOOLS.ERASER}
            aria-label="eraser"
            onClick={() => setActiveTool(TOOLS.ERASER)}
            disabled={isDrawingDisabled}
          >
            <EraserIcon />
          </ToggleButton>
        </ToggleButtonGroup>

        {/* Stroke Width */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 150 }}>
          <Typography variant="body2" sx={{ minWidth: 'fit-content' }}>
            Stroke:
          </Typography>
          <Slider
            value={strokeWidth}
            onChange={(e, value) => setStrokeWidth(value)}
            min={1}
            max={10}
            size="small"
            disabled={isDrawingDisabled}
          />
        </Box>

        {/* Selected Mask Info */}
        {selectedMask && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box
              sx={{
                width: 20,
                height: 20,
                backgroundColor: selectedMask.color,
                border: '1px solid #ccc',
                borderRadius: 1
              }}
            />
            <Typography variant="body2">{selectedMask.mask_type}</Typography>
          </Box>
        )}

        {/* Unsaved Changes Indicator */}
        {patchState.hasUnsavedChanges && (
          <Chip
            label={`${patchState.newAnnotations.length} new, ${patchState.deletedAnnotationIds.length} deleted`}
            color="warning"
            size="small"
            variant="outlined"
          />
        )}

        {/* Action Buttons */}
        <Box sx={{ marginLeft: 'auto', display: 'flex', gap: 1 }}>
          <IconButton
            onClick={handleUndo}
            size="small"
            disabled={actionStack.length === 0}
            title="Undo last annotation"
          >
            <UndoIcon />
          </IconButton>
          <IconButton
            onClick={handleClearNew}
            size="small"
            disabled={patchState.newAnnotations.length === 0}
            title="Clear all new annotations"
          >
            <ClearIcon />
          </IconButton>
          {/* <IconButton
            onClick={handleDeleteSelected}
            size="small"
            disabled={activeTool !== TOOLS.PAN}
            title="Delete selected annotations"
          >
            <DeleteIcon />
          </IconButton> */}
          <Button
            onClick={handleSave}
            size="small"
            variant="contained"
            startIcon={<SaveIcon />}
            disabled={!patchState.hasUnsavedChanges}
          >
            Save
          </Button>
        </Box>
      </Paper>

      {/* Canvas Container */}
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          overflow: 'hidden',
          backgroundColor: '#f5f5f5'
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            border: '1px solid #ddd',
            cursor: getCursor()
          }}
        />
      </Box>

      {/* Status Messages */}
      {!selectedMask && (
        <Box sx={{ p: 1, textAlign: 'center', backgroundColor: '#fff3cd', borderTop: '1px solid #ffeaa7' }}>
          <Typography variant="body2" color="warning.main">
            Select a mask from the sidebar to start annotating
          </Typography>
        </Box>
      )}

      {selectedMask && !visibleMaskIds.includes(selectedMask.uid) && (
        <Box sx={{ p: 1, textAlign: 'center', backgroundColor: '#fff3cd', borderTop: '1px solid #ffeaa7' }}>
          <Typography variant="body2" color="warning.main">
            The selected mask is hidden. Toggle it visible to edit.
          </Typography>
        </Box>
      )}
    </Box>
  );
});

export default CanvasEditor;