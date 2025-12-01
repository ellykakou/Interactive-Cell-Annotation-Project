import os
from datetime import timedelta
import sys

def get_base_directory():
    # If running as a PyInstaller executable, use user's home directory for persistence
    if getattr(sys, 'frozen', False):
        base = os.path.expanduser('~/.my_flask_app_data')
        os.makedirs(base, exist_ok=True)  # Ensure the folder exists
        return base
    else:
        # In development, use the current file's location
        return os.path.abspath(os.path.dirname(__file__))

base_directory = get_base_directory()
db_dir = os.path.join(base_directory, 'database')
os.makedirs(db_dir, exist_ok=True)

class Config:
    # Database
    SQLALCHEMY_DATABASE_URI = f'sqlite:///{os.path.join(base_directory, "database", "app.db")}'
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Storage paths
    STORAGE_PATH = os.path.join(base_directory, 'storage')
    UPLOAD_FOLDER = os.path.join(STORAGE_PATH, 'images', 'original')
    CONVERTED_FOLDER = os.path.join(STORAGE_PATH, 'images', 'converted')
    MASKS_FOLDER = os.path.join(STORAGE_PATH, 'masks')
    PATCHES_FOLDER = os.path.join(STORAGE_PATH, 'patches')
    
    # File upload settings
    MAX_CONTENT_LENGTH = 500 * 1024 * 1024 # 500 MB filesize in bytes
    ALLOWED_EXTENSIONS = {'svs', 'jpg', 'jpeg', 'png'}
    
    # Thumbnail settings
    THUMBNAIL_SIZE = (256, 256)

class DevelopmentConfig(Config):
    DEBUG = True
    TESTING = False

class ProductionConfig(Config):
    DEBUG = False
    TESTING = False

class TestingConfig(Config):
    DEBUG = True
    TESTING = True
    # Use in-memory database for testing
    SQLALCHEMY_DATABASE_URI = 'sqlite:///:memory:'
    # Disable CSRF for testing
    WTF_CSRF_ENABLED = False

    # Use test storage folder
    # Storage paths
    STORAGE_PATH = os.path.join(base_directory, 'test_storage')
    UPLOAD_FOLDER = os.path.join(STORAGE_PATH, 'images', 'original')
    CONVERTED_FOLDER = os.path.join(STORAGE_PATH, 'images', 'converted')
    MASKS_FOLDER = os.path.join(STORAGE_PATH, 'masks')
    PATCHES_FOLDER = os.path.join(STORAGE_PATH, 'patches')

config_by_name = {
    'development': DevelopmentConfig,
    'testing': TestingConfig
}

def get_config(env_name=None):
    """Get config based on environment name or FLASK_ENV variable"""
    if env_name is None:
        env_name = os.getenv('FLASK_ENV', 'development')
    return config_by_name.get(env_name, DevelopmentConfig)