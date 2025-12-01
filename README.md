# Cell Annotator

## Python environment

If you already have a virtual environment in place you can skip step&nbsp;1.

1. `python3 -m venv env`
2. Activate the environment
	- Windows: `env\Scripts\activate`
	- macOS/Linux: `source env/bin/activate`
3. Install backend dependencies: `pip install -r requirements.txt`

## OpenSlide dependency

The backend requires OpenSlide for whole slide image support.

**macOS**

```
brew install openslide
```

**Windows**

1. Download the latest binary release (4.0.0.8) from <https://openslide.org/download/>.
2. Extract it in `C:\OpenSlide`.

When packaging the desktop application you can either leave the binaries in place and expose them via the `OPENSLIDE_DLL_PATH` environment variable (see later)

## Running the web stack

### Build Frontend (Vite)

```
cd src/frontend
npm install
npm run build
```

### Backend (Flask)

```
cd src/backend
python3 app.py
```

### Accessing the app

Open <http://127.0.0.1:5050> (or the port printed by terminal).

## Packaging the desktop app

The Electron shell lives under `src/desktop-shell` and packages the Flask backend with PyInstaller plus the compiled frontend.

### Prerequisites

- Node.js 18+ (ships with npm)
- Be inside the Python virtual environment with project dependencies (`pip install -r requirements.txt`)
- Ensure the frontend dependencies were installed at least once  
  `cd src/frontend && npm install`

- `cd src/desktop-shell`
- Install dev dependencies `npm install`


> Important Note:
> the .EXE can only be built on Windows machines
> the .DMG can only be build on MacOs Machines

### Build steps - Windows

1. Open CMD as administrator
2. cd to the SOFT3888_TU12_03_P29 folder
3. Make the OpenSlide distribution discoverable by PyInstaller. Either:
	 - Set an environment variable for the current cmd session before running the build:
		 ```command prompt
		 set OPENSLIDE_DLL_PATH=C:\OpenSlide\openslide-bin-4.0.0.8-windows-x64
		 ```
     - or copy the extracted archive into `src/backend/openslide/windows` (the folder should contain `bin`, `share`, and `etc`).


4. Run: `npm run dist:win`


### Build steps - MacOs
1. run: `npm run dist:mac`

### Executing Build

Artifacts land in `release/` at the repository root. The .dmg and .exe files will be found there

## Running Tests

The project includes a comprehensive testing suite for the backend Flask application using pytest.

### Prerequisites for Testing

1. **Activate your Python virtual environment:**
   ```
   source env/bin/activate
   ```

2. **Ensure all dependencies are installed:**
   ```
   cd src/backend
   pip install -r requirements.txt
   ```

### Running Backend Tests

**Navigate to the backend directory:**
```bash
cd src/backend
```

**Run all tests:**
```bash
pytest
```

**You can run specific test files:**
```bash
pytest tests/test_app.py              # Test Flask routes
pytest tests/test_image_services.py   # Test image handling
pytest tests/test_masks_services.py   # Test mask functionality
pytest tests/test_patch_services.py   # Test patch processing
```

### Test Coverage

Tests are configured to generate coverage reports with an 80% minimum threshold:

- **View coverage in terminal:** Coverage is shown automatically when running tests
- **Generate HTML coverage report:**
  ```
  pytest --cov-report=html
  open htmlcov/index.html
  ```
