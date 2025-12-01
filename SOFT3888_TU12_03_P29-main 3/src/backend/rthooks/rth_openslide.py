# rthooks/rth_openslide.py
import ctypes
import os
import sys


def _prepend_env_path(var_name, value):
    current = os.environ.get(var_name, "")
    parts = [value]
    if current:
        parts.append(current)
    os.environ[var_name] = os.pathsep.join(parts)


libdir = getattr(sys, "_MEIPASS", None)

if sys.platform == "darwin" and libdir:
    _prepend_env_path("DYLD_LIBRARY_PATH", libdir)
    for name in ("libopenslide.1.dylib", "libopenslide.dylib"):
        candidate = os.path.join(libdir, name)
        if os.path.exists(candidate):
            try:
                ctypes.CDLL(candidate)
                break
            except Exception:
                pass
elif sys.platform == "win32" and libdir:
    candidate_dirs = [
        os.path.join(libdir, "openslide", "bin"),
        os.path.join(libdir, "openslide"),
        libdir,
    ]

    for directory in candidate_dirs:
        if os.path.isdir(directory):
            try:
                os.add_dll_directory(directory)
            except (AttributeError, FileNotFoundError):
                pass
            _prepend_env_path("PATH", directory)

    for name in ("openslide.dll", "libopenslide-0.dll"):
        candidate = next((os.path.join(directory, name) for directory in candidate_dirs if os.path.exists(os.path.join(directory, name))), None)
        if candidate:
            try:
                ctypes.WinDLL(candidate)
                break
            except Exception:
                pass
