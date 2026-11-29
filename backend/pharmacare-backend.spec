# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for the local pharmacy API.

Run from backend/:  .venv/bin/pyinstaller --noconfirm pharmacare-backend.spec

The shop database is not collected. It lives in the per-user app-data folder
and is created on first launch.
"""

from PyInstaller.utils.hooks import collect_submodules

block_cipher = None

hidden = []
for package in ("uvicorn", "alembic", "sqlalchemy", "argon2", "multipart"):
    hidden += collect_submodules(package)

a = Analysis(
    ["launcher.py"],
    pathex=["."],
    binaries=[],
    datas=[("alembic.ini", "."), ("migrations", "migrations")],
    hiddenimports=hidden,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pharmacy.db"],
    cipher=block_cipher,
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name="pharmacare-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
)
