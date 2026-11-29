# Windows packaging

Part A of phase 09. **No installer was built on this machine.** This file was written on macOS. A Windows `.exe` has to be produced on Windows. Do not treat a missing file as a finished setup program.

The desktop shell is **Electron 22.3.27**. That is the last Electron release that starts on Windows 7, Windows 8, and Windows 8.1. Electron 23 and later do not run on those systems, so do not upgrade Electron while those PCs are still in use.

The installed app is version **0.1.0**. It speaks Alembic revision **0006_sync_state** and sync `schema_version` **1**. `/health` reports those three values. If the SQLite file is already at a revision this build does not know, the API refuses to start and does not change the file.

## Development, unchanged

On a Mac or a Windows dev PC, keep two processes:

```bash
cd backend && source .venv/bin/activate && python run.py
```

```bash
cd desktop && npm install && npm run dev
```

`run.py` reloads on code changes, listens on `127.0.0.1:8000`, and does not require a launch secret. The shop database stays at `backend/data/pharmacy.db` unless `PHARMACARE_DATA_DIR` is set.

## What the installer is supposed to do

On a Windows PC, from a clean checkout:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-packaging.txt
scripts\build_backend.sh
```

On Windows, if `sh` is unavailable, run the same PyInstaller command from `backend/`:

```bat
.venv\Scripts\pyinstaller.exe --noconfirm pharmacare-backend.spec
```

That writes `backend\dist\pharmacare-backend.exe`. The spec does not collect `backend\data\pharmacy.db` or any other shop database.

Then:

```bash
cd desktop
npm install
npm run dist:win
```

`npm run dist:win` builds the React app and runs electron-builder NSIS. The expected artifact is:

`desktop/release/PharmacyManager-Setup-0.1.0.exe`

electron-builder copies `backend/dist/pharmacare-backend.exe` into the installer as `resources/backend/pharmacare-backend.exe`. If that file is missing, the Windows build fails. That is intentional.

A packaged launch:

1. Electron starts `pharmacare-backend.exe`.
2. The API binds only `127.0.0.1`, on a port the OS chooses.
3. Electron sends a one-launch secret. The API rejects every request, including `/health`, when that header is missing.
4. Electron waits until `/health` returns 200, then opens the window.
5. If the API does not become ready, a dialog says so and the app quits.
6. Quitting Electron stops the API process. The API stops the sync worker and closes the database.

Ordinary use does not need the internet. Sync runs only after a device code is saved.

## Data survives install, upgrade, and uninstall

The database is not inside the install folder. An installed build (`PHARMACARE_ENV=production`, which the packaged API sets) uses:

`%LOCALAPPDATA%\PharmaCare\pharmacy.db`

Backups are `%LOCALAPPDATA%\PharmaCare\backups\`. The device credential file is under `%LOCALAPPDATA%\PharmaCare\secrets\`.

NSIS is configured with `deleteAppDataOnUninstall: false`. Uninstall removes the program files and the Start menu shortcut. It does not delete `%LOCALAPPDATA%\PharmaCare`. An upgrade installs over the program files and leaves that folder in place. The next launch runs Alembic forward. A second launch keeps the same shop `public_id`.

## Code signing

This build is **not code-signed**. `signAndEditExecutable` is false, and there is no certificate in the repository. Windows SmartScreen will warn. Do not tell a shop the installer is signed.

To sign later, set electron-builder's `CSC_LINK` and `CSC_KEY_PASSWORD` on the build machine. Those values stay out of git.

## Not verified

No Windows machine was used. These were not run:

- Fresh install
- Offline start
- Manager login in the installed app
- Inventory and prescription history in the installed app
- Pending outbox rows after restart
- Upgrade
- Backup restore from the installed app
- Uninstall and reinstall, then confirming the database is still there

Automated checks that did run, on macOS, 29 November 2026: `cd backend && .venv/bin/pytest` → **108 passed**. That includes a non-loopback bind refusal, a migration of an already populated SQLite file that keeps its rows, a second launch that keeps `public_id`, and a newer database revision that is left unchanged.
