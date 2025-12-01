# -*- mode: python ; coding: utf-8 -*-
import os
import sys
from pathlib import Path

BACKEND_DIR = Path.cwd().resolve()
FRONTEND_DIST = (BACKEND_DIR.parent / "frontend" / "dist").resolve()

# Exact libs from `otool -L /opt/homebrew/lib/libopenslide.1.dylib`
REQ_LIBS = [
    "/opt/homebrew/lib/libopenslide.1.dylib",
    "/opt/homebrew/lib/libopenslide.dylib",          # helpful alias
    "/opt/homebrew/opt/glib/lib/libglib-2.0.0.dylib",
    "/opt/homebrew/opt/glib/lib/libgio-2.0.0.dylib",
    "/opt/homebrew/opt/glib/lib/libgobject-2.0.0.dylib",
    "/opt/homebrew/opt/gdk-pixbuf/lib/libgdk_pixbuf-2.0.0.dylib",
    "/opt/homebrew/opt/cairo/lib/libcairo.2.dylib",
    "/opt/homebrew/opt/libdicom/lib/libdicom.1.dylib",
    "/opt/homebrew/opt/sqlite/lib/libsqlite3.0.dylib",
    "/opt/homebrew/opt/libxml2/lib/libxml2.2.dylib",
    "/opt/homebrew/opt/libtiff/lib/libtiff.6.dylib",
    "/opt/homebrew/opt/openjpeg/lib/libopenjp2.7.dylib",
    "/opt/homebrew/opt/jpeg-turbo/lib/libjpeg.8.dylib",
    "/opt/homebrew/opt/libpng/lib/libpng16.16.dylib",
]

def add_if_exists(paths, dest="."):
    out = []
    for p in paths:
        if Path(p).exists():
            out.append((p, dest))
    return out

def collect_tree(src_dir, dest_root):
    files = []
    src_dir = Path(src_dir)
    if not src_dir.exists():
        return files
    for item in src_dir.rglob("*"):
        if item.is_file():
            relative = item.relative_to(src_dir).as_posix()
            files.append((str(item), os.path.join(dest_root, relative)))
    return files

binaries = []
datas = []

if sys.platform == "darwin":
    binaries += add_if_exists(REQ_LIBS)
elif sys.platform == "win32":
    env_dir = os.environ.get("OPENSLIDE_DLL_PATH")
    candidate_dirs = [
        Path(env_dir) if env_dir else None,
        BACKEND_DIR / "openslide" / "windows",
        Path(r"C:\\OpenSlide\\openslide-bin-4.0.0.8-windows-x64"),
    ]
    openslide_root = next((p for p in candidate_dirs if p and p.exists()), None)
    if openslide_root:
        openslide_bin = openslide_root / "bin"
        if openslide_bin.exists():
            binaries.extend((str(dll), os.path.join("openslide", "bin")) for dll in openslide_bin.glob("*.dll"))
        else:
            binaries.extend((str(dll), "openslide") for dll in openslide_root.glob("*.dll"))

        for extra_dir in ("share", "etc" ):
            candidate = openslide_root / extra_dir
            if candidate.exists():
                datas.extend(collect_tree(candidate, os.path.join("openslide", extra_dir)))
    else:
        print("[PyInstaller] Warning: OpenSlide distribution not found. Set OPENSLIDE_DLL_PATH to the directory containing the Windows binaries before building.")
else:
    binaries += add_if_exists(REQ_LIBS)

datas += [
    (str(FRONTEND_DIST), "frontend/dist"),
    ("config.py", "."),
]

hiddenimports = ["openslide", "PIL"]

a = Analysis(
    ['app.py'],
    pathex=['.'],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    runtime_hooks=['rthooks/rth_openslide.py'],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='soft3888_backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,
)
