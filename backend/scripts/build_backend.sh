#!/bin/sh
# Build the local API into one file: dist/pharmacare-backend (or .exe on Windows).
# Does not read or bundle backend/data/pharmacy.db.
set -eu
cd "$(dirname "$0")/.."
if [ ! -x .venv/bin/pyinstaller ] && [ ! -x .venv/Scripts/pyinstaller.exe ]; then
  echo "Install packaging tools first: .venv/bin/pip install -r requirements-packaging.txt" >&2
  exit 1
fi
if [ -x .venv/Scripts/pyinstaller.exe ]; then
  .venv/Scripts/pyinstaller.exe --noconfirm pharmacare-backend.spec
else
  .venv/bin/pyinstaller --noconfirm pharmacare-backend.spec
fi
echo "Built: dist/pharmacare-backend"
