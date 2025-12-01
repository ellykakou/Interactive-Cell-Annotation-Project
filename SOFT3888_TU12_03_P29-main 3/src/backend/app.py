import os
import sys
from pathlib import Path


def _configure_openslide_windows():
    if sys.platform != "win32":
        return

    candidate_dirs = []

    env_dir = os.environ.get("OPENSLIDE_DLL_PATH")
    if env_dir:
        candidate_dirs.append(env_dir)

    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidate_dirs.extend([
            exe_dir,
            exe_dir / "openslide" / "bin",
            exe_dir / "openslide",
        ])
    else:
        repo_root = Path(__file__).resolve().parent
        candidate_dirs.extend([
            repo_root / "openslide" / "windows" / "bin",
            repo_root / "openslide" / "windows",
            Path(r"C:\OpenSlide\openslide-bin-4.0.0.8-windows-x64\bin"),
        ])

    added = False
    for directory in candidate_dirs:
        directory = Path(directory)
        if directory.is_dir():
            try:
                os.add_dll_directory(str(directory))
                added = True
            except (FileNotFoundError, OSError):
                continue

    if not added:
        print("Warning: OpenSlide DLL directory not found. Set OPENSLIDE_DLL_PATH before running on Windows.")


_configure_openslide_windows()

from flask import Flask, request, jsonify, send_file, send_from_directory
from flask_cors import CORS
from config import config_by_name, get_config
from database import db, migrate
from database.schemas import marsh
from database.models import Image, Patch
from services import images
from services import masks as mask_service
from services import annotations as annotation_service
from services import patches as patch
from datetime import datetime
from zoneinfo import ZoneInfo
import socket
import time
import webbrowser
from urllib.request import urlopen

def _frontend_dir():
    """
    Return absolute path to the React build dir in both
    dev (source tree) and PyInstaller-frozen runtime.
    """
    # When frozen, MEIPASS points inside the bundled tmp dir
    base = getattr(sys, "_MEIPASS", os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
    return os.path.join(base, "frontend", "dist")

def create_app(config_name=None):
    app = Flask(
        __name__,
        static_folder=_frontend_dir(),  # points at frontend/dist
        static_url_path='/'            # serve static from root
    )
    
    # Load configuration
    if config_name:
        app.config.from_object(config_by_name[config_name])
    else:
        app.config.from_object(get_config())
    
    # Init extensions
    db.init_app(app)
    migrate.init_app(app, db)
    marsh.init_app(app)
    
    # Configure CORS more permissively for development
    # if os.environ.get("FLASK_DEV", "0") == "1":
    CORS(app, 
        origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5050", "http://127.0.0.1:5050"],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "Accept", "X-Requested-With", "Origin"],
        supports_credentials=True,
        expose_headers=["Content-Type", "Authorization"],
        send_wildcard=False,
        vary_header=True)

    # register routes
    register_routes(app)

    
    # Create storage directories if they don't exist
    with app.app_context():
        create_storage_directories(app)

    # --- SPA catch-all: serve index.html for unknown routes ---
    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve_frontend(path):
        dist = _frontend_dir()
        full_path = os.path.join(dist, path)
        if path and os.path.exists(full_path) and os.path.isfile(full_path):
            return send_from_directory(dist, path)
        # SPA fallback
        return send_from_directory(dist, 'index.html')
        
    return app

def create_storage_directories(app):
    # Create directories
    directories = [
        app.config.get('STORAGE_PATH', 'storage'),
        app.config.get('UPLOAD_FOLDER', 'storage/images/original'),
        app.config.get('CONVERTED_FOLDER', 'storage/images/converted'),
        app.config.get('MASKS_FOLDER', 'storage/masks'),
        app.config.get('PATCHES_FOLDER', 'storage/patches')
    ]
    
    for directory in directories:
        os.makedirs(directory, exist_ok=True)

def register_routes(app):
    @app.route('/metadata/<string:image_uid>', methods=['GET'])
    def get_metadata(image_uid):
        try:
            data = images.get_image(image_uid)
            if not data:
                return jsonify({'success': False, 'error': 'Image not found'}), 404
            return jsonify({'success': True, 'metadata': data}), 200
        except Exception as e:
            print(f"Error fetching metadata: {e}")
            return jsonify({'success': False, 'error': 'Failed to fetch metadata'}), 500
    # Health check
    @app.route('/health', methods=['GET'])
    def health_check():
        return jsonify({
            'status': 'healthy',
            'timestamp': datetime.now(ZoneInfo('Australia/Sydney')).isoformat(),
            'message': 'Flask API is running'
        }), 200


    @app.route('/images/upload', methods=['POST'])
    def upload_single_image():
        

        if 'file' not in request.files:
            return jsonify({'error': 'No files provided'}), 400

        f = request.files['file']
        if not f or f.filename == "":
            return jsonify({'error': 'No file selected'}), 400

        try:
            patch_amt = request.form.get("patchAmt", type=int)
            image_data = images.upload_image(f, patch_amt)
            print(f"Uploaded image UID: {image_data['uid']}")
            return jsonify({'success': True, 'image': image_data}), 200
        except ValueError as ve:
            db.session.rollback()
            return jsonify({'error': 'Invalid file', 'details': str(ve)}), 400
        except Exception as e:
            db.session.rollback()
            print(f"Upload failed: {e}")
            return jsonify({'error': 'Failed to upload image'}), 500

        
    @app.route('/recentAnnotations', methods=['GET', 'OPTIONS'])
    def get_recent_annotations():
        if request.method == 'OPTIONS':
            # Handle preflight request
            response = jsonify({'status': 'ok'})
            response.headers.add('Access-Control-Allow-Origin', 'http://localhost:5173')
            response.headers.add('Access-Control-Allow-Headers', 'Content-Type,Authorization')
            response.headers.add('Access-Control-Allow-Methods', 'GET,OPTIONS')
            response.headers.add('Access-Control-Allow-Credentials', 'true')
            return response
            
        try:
            annotations = images.get_annotation_history()
            return jsonify({
                'success': True,
                'annotations': annotations
            }), 200
        except Exception as e:
            return jsonify({
                'success': False,
                'error': 'Failed to fetch annotations'
            }), 500

    # PATCH LISTING FOR AN IMAGE
    @app.route('/images/<string:image_uid>/patches', methods=['GET'])
    def get_image_patches(image_uid):
        print(image_uid)
        try:
            patch_list = patch.get_patches(image_uid)
            return jsonify({
                'success': True,
                'patches': patch_list
            }), 200
        except Exception as e:
            print(f"Error fetching patches for image {image_uid}: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to fetch patches'
            }), 500
    

    # MASK MANAGEMENT ROUTES
    @app.route('/patches/<string:patch_uid>/masks', methods=["GET"])
    def get_patch_masks(patch_uid):
        """Get all masks for a specific patch, including annotations"""
        try:
            masks = mask_service.get_patch_masks_with_annotations(patch_uid)
            if masks is None:
                return jsonify({
                    'success': False,
                    'error': 'Patch not found'
                }), 404
            return jsonify({
                'success': True,
                'masks': masks
            }), 200
        except Exception as e:
            print(f"Error fetching masks: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to fetch masks'
            }), 500
    
    
    @app.route('/patches/<string:patch_uid>/masks', methods=['POST'])
    def create_patch_mask(patch_uid):
        """Create a new mask for a patch"""
        try:
            data = request.get_json()
            if not data:
                return jsonify({'error': 'No data provided'}), 400

            mask_type = data.get('mask_type')
            color_hex = data.get('color_hex', '#FF0000')

            if not mask_type:
                return jsonify({'error': 'Mask type is required'}), 400

            mask_data = mask_service.create_mask(patch_uid, mask_type, color_hex)
            if not mask_data:
                return jsonify({'error': 'Failed to create mask or mask type already exists'}), 400

            return jsonify({
                'success': True,
                'mask': mask_data
            }), 201

        except Exception as e:
            print(f"Error creating mask: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to create mask'
            }), 500
    
    @app.route('/masks/<string:mask_uid>', methods=['PUT'])
    def update_mask(mask_uid):
        """Update mask properties"""
        try:
            data = request.get_json()
            if not data:
                return jsonify({'error': 'No data provided'}), 400

            mask_type = data.get('mask_type')
            color_hex = data.get('color_hex')

            mask_data = mask_service.update_mask(mask_uid, mask_type, color_hex)
            if not mask_data:
                return jsonify({'error': 'Failed to update mask or mask not found'}), 400

            return jsonify({
                'success': True,
                'mask': mask_data
            }), 200

        except Exception as e:
            print(f"Error updating mask: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to update mask'
            }), 500
    
    @app.route('/masks/<string:mask_uid>', methods=['DELETE'])
    def delete_mask_route(mask_uid):
        """Delete a mask and all its annotations"""
        try:
            success = mask_service.delete_mask(mask_uid)
            if not success:
                return jsonify({'error': 'Failed to delete mask or mask not found'}), 400

            return jsonify({
                'success': True,
                'message': 'Mask deleted successfully'
            }), 200

        except Exception as e:
            print(f"Error deleting mask: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to delete mask'
            }), 500
    
    # ANNOTATION MANAGEMENT ROUTES
    
    @app.route('/masks/<string:mask_uid>/annotations', methods=['POST'])
    def create_annotation_route(mask_uid):
        """Create a new annotation for a mask"""
        try:
            data = request.get_json()
            if not data:
                return jsonify({'error': 'No data provided'}), 400

            tool_type = data.get('tool_type')
            fabric_object = data.get('fabric_object')

            if not tool_type or not fabric_object:
                return jsonify({'error': 'Tool type and fabric object are required'}), 400

            annotation_data = annotation_service.create_annotation(mask_uid, tool_type, fabric_object)
            if not annotation_data:
                return jsonify({'error': 'Failed to create annotation'}), 400

            return jsonify({
                'success': True,
                'annotation': annotation_data
            }), 201

        except Exception as e:
            print(f"Error creating annotation: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to create annotation'
            }), 500
    
    @app.route('/annotations/<string:annotation_uid>', methods=['DELETE'])
    def delete_annotation_route(annotation_uid):
        """Delete an annotation"""
        try:
            success = annotation_service.delete_annotation(annotation_uid)
            if not success:
                return jsonify({'error': 'Failed to delete annotation or annotation not found'}), 400

            return jsonify({
                'success': True,
                'message': 'Annotation deleted successfully'
            }), 200

        except Exception as e:
            print(f"Error deleting annotation: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to delete annotation'
            }), 500
    
    # VIEW STATE MANAGEMENT (removed)
    
    # CONVERTED IMAGE SERVING
    
    @app.route('/images/converted/<string:image_uid>')
    def get_converted_image(image_uid):
        """Serve converted image for display in the canvas (PNG)"""
        try:
            img = Image.query.get(image_uid)
            if not img or not img.converted_path or not os.path.exists(img.converted_path):
                return jsonify({'error': 'Converted image not found'}), 404
            # Let Flask infer mimetype from extension; PNG expected
            return send_file(img.converted_path)
        except Exception as e:
            print(f"Error serving converted image: {e}")
            return jsonify({'error': 'Failed to serve image'}), 500

    @app.route('/patches/<string:patch_uid>/image')
    def get_patch_image(patch_uid):
        try:
            p = Patch.query.get(patch_uid)
            if not p or not p.file_path:
                return jsonify({'error': 'Patch image not found'}), 404
            # Resolve to absolute path if stored as relative
            path = p.file_path
            if not os.path.isabs(path):
                storage_root = app.config.get('STORAGE_PATH', 'storage')
                path = os.path.join(storage_root, path)
            if not os.path.exists(path):
                return jsonify({'error': 'Patch image not found'}), 404
            return send_file(path)
        except Exception as e:
            print(f"Error serving patch image: {e}")
            return jsonify({'error': 'Failed to serve patch image'}), 500

    @app.route('/api/export/convert-to-tiff', methods=['POST'])
    def convert_to_tiff():
        """Convert uploaded PNG image to TIFF format"""
        try:
            if 'image' not in request.files:
                return jsonify({'error': 'No image file provided'}), 400
                
            image_file = request.files['image']
            target_format = request.form.get('target_format', 'tiff').lower()
            filename = request.form.get('filename', 'export')
            
            if target_format != 'tiff':
                return jsonify({'error': 'Only TIFF conversion is supported'}), 400
            
            # Open the uploaded PNG image
            from PIL import Image as PILImage
            png_image = PILImage.open(image_file.stream)
            
            # Convert to TIFF using existing export_conversion function
            tiff_image = images.export_conversion(png_image, target_format)
            
            # Save TIFF to memory buffer
            import io
            output_buffer = io.BytesIO()
            tiff_image.save(output_buffer, format='TIFF')
            output_buffer.seek(0)
            
            # Return the TIFF file as download
            return send_file(
                output_buffer,
                mimetype='image/tiff',
                as_attachment=True,
                download_name=f"{filename}.tiff"
            )
            
        except Exception as e:
            print(f"Error converting to TIFF: {e}")
            return jsonify({'error': f'TIFF conversion failed: {str(e)}'}), 500
        

    @app.route('/images/<string:image_uid>', methods=['DELETE'])
    def delete_image_route(image_uid):
        if request.method == 'OPTIONS':
            # Handle CORS preflight request
            response = jsonify({'status': 'ok'})
            response.headers.add('Access-Control-Allow-Origin', 'http://localhost:5173')
            response.headers.add('Access-Control-Allow-Headers', 'Content-Type,Authorization')
            response.headers.add('Access-Control-Allow-Methods', 'DELETE,OPTIONS')
            response.headers.add('Access-Control-Allow-Credentials', 'true')
            return response

        try:
            success = images.delete_image(image_uid)
            if not success:
                return jsonify({'success': False, 'error': 'Image not found'}), 404

            return jsonify({
                'success': True,
                'message': 'Image and associated data deleted successfully'
            }), 200

        except Exception as e:
            print(f"Error deleting image {image_uid}: {e}")
            return jsonify({
                'success': False,
                'error': 'Failed to delete image'
            }), 500

if __name__ == '__main__':
    import multiprocessing
    multiprocessing.freeze_support()

    # Create the app
    app = create_app()
    with app.app_context():
        db.create_all()

    # Run Flask without the reloader (important to avoid duplicate tabs)
    app.run(host="127.0.0.1", port=5050, use_reloader=False)


    