# Local authentication

The shop manager signs in on this computer only. The password is checked by the local FastAPI process against SQLite. Railway, Vercel, and the internet are not involved. Password hashes, session tokens, and recovery codes are not written to `sync_outbox`.

Someone with physical control of a fresh installation, before any manager exists, can create the first account. After that, `POST /api/v1/auth/setup` is refused.

## What is stored

`staff` holds the manager: username, Argon2id `password_hash`, role `store_manager`, `is_active`, `created_at`, `updated_at`, `last_login_at`. The integer `id` is the stable local identifier recorded on audit rows. The password is never stored in a reversible form. An older PBKDF2 hash still verifies once and is replaced with Argon2id on that sign-in.

`staff_sessions` stores SHA-256 of the session token, not the token. A session lasts 12 hours from creation and ends after 8 hours without a request. Logout sets `revoked_at`. The raw token is kept in the Electron main process for the life of that run. It is not written to `localStorage`. Closing the app drops it, so the next launch asks for the password again. The database row can still be valid until it expires; without the token in memory the UI cannot use it.

`manager_recovery` stores an Argon2id verifier for one recovery code. The code is shown once: at first setup, on the first sign-in if no code exists yet, after a password change, and after a successful recovery (a new code replaces the used one).

## Endpoints

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/v1/auth/setup` | Public. Says only whether setup is still needed. |
| POST | `/api/v1/auth/setup` | Public until a manager exists, then 409. |
| POST | `/api/v1/auth/login` | Public. Same error for an unknown username and a wrong password. |
| POST | `/api/v1/auth/recover` | Public. Needs the recovery code. |
| POST | `/api/v1/auth/logout` | Current session. |
| GET | `/api/v1/auth/me` | Current session. Returns id, name, username, role, and pharmacy. No password hash. |
| POST | `/api/v1/auth/change-password` | Current session and the current password. Revokes other sessions. |

Eight failed attempts for the same username within 15 minutes return 429. The account is not locked forever.

Every other `/api/v1` route requires the session. `/health` stays open so Electron can see that the API started. When Electron started the API, requests also need the per-launch secret. That secret is not the manager's password and is not a session.

The API listens on `127.0.0.1` only.

## Electron

The renderer does not hold the session token when it is running inside Electron. `desktop/electron/localApi.js` keeps the token in the main process and attaches it to local requests. The preload exposes `request`, `print`, and `printPrescription` only.

A page opened in a browser against the Vite dev server has no main process. That fallback keeps the token in a JavaScript variable for that page only, still not in `localStorage`.

## If the password and the recovery code are both lost

The application will not reset the password from file access or a hidden account. Restore a backup taken while a known password or recovery code still worked. A person who can edit `pharmacy.db` outside the app can change rows, which is the same as having the computer's files. There is no developer bypass inside the app.

## Windows check

1. Install or run the app with no network.
2. Create the first manager. Write down the recovery code before continuing.
3. Quit and open the app again. The login screen should appear.
4. Sign in. Open inventory, a patient, and a prescription.
5. Sign out. Confirm those screens are gone.
6. Use Forgot password with the recovery code. Confirm the old code no longer works and a new code is shown.
