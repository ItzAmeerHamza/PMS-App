import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from sqlalchemy.orm import Session, joinedload

from .. import models
from ..core.audit import record_audit
from ..core.transaction import business_transaction

SESSION_HOURS = 12
IDLE_HOURS = 8
MIN_PASSWORD_LENGTH = 8
MANAGER_ROLE = "store_manager"
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_MAX_FAILURES = 8

_login_failures: dict[str, list[float]] = {}

# Installed shops start with this manager. The password is not stored here.
DEFAULT_MANAGER_USERNAME = "manager"
DEFAULT_MANAGER_HASH = "$argon2id$v=19$m=65536,t=3,p=4$zmdIPnTuiITr2S5UtVF7MQ$UAVmwHZYMdjTIaFSg6R9Y1zTwrczWtbHR5ge11Db9C4"

# Argon2id with argon2-cffi's defaults (RFC 9106 low-memory profile).
_hasher = PasswordHasher()


class SetupError(ValueError):
    pass


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def _verify_legacy_pbkdf2(password: str, stored: str) -> bool:
    """Hashes written before phase 02: ``<hex salt>$<hex digest>``, PBKDF2-SHA256, 120,000 rounds."""
    try:
        salt, digest = stored.split("$", 1)
        check = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000).hex()
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(check, digest)


def is_legacy_hash(stored: str) -> bool:
    return not stored.startswith("$argon2")


def verify_password(password: str, stored: str) -> bool:
    if not stored:
        return False
    if is_legacy_hash(stored):
        return _verify_legacy_pbkdf2(password, stored)
    try:
        return _hasher.verify(stored, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(stored: str) -> bool:
    if is_legacy_hash(stored):
        return True
    try:
        return _hasher.check_needs_rehash(stored)
    except InvalidHashError:
        return True


def validate_new_password(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SetupError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")


def clear_login_limits() -> None:
    _login_failures.clear()


def _login_key(username: str) -> str:
    return (username or "").strip().casefold()


def login_is_limited(username: str) -> bool:
    now = time.monotonic()
    key = _login_key(username)
    recent = [stamp for stamp in _login_failures.get(key, []) if now - stamp < LOGIN_WINDOW_SECONDS]
    _login_failures[key] = recent
    return len(recent) >= LOGIN_MAX_FAILURES


def note_login_failure(username: str) -> None:
    _login_failures.setdefault(_login_key(username), []).append(time.monotonic())


class TooManyAttempts(ValueError):
    pass


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _new_recovery_code(db: Session, staff: models.Staff) -> str:
    code = secrets.token_urlsafe(18)
    now = datetime.now(timezone.utc)
    row = db.query(models.ManagerRecovery).filter(models.ManagerRecovery.staff_id == staff.id).first()
    if row is None:
        db.add(models.ManagerRecovery(staff_id=staff.id, code_hash=hash_password(code), created_at=now))
    else:
        row.code_hash = hash_password(code)
        row.created_at = now
        row.used_at = None
    return code


def serialize_staff(staff: models.Staff) -> dict:
    pharmacy = staff.pharmacy
    return {
        "id": staff.id,
        "full_name": staff.full_name,
        "username": staff.username,
        "role": staff.role,
        "pharmacy": {
            "id": pharmacy.id,
            "name": pharmacy.name,
            "address": pharmacy.address,
            "phone": pharmacy.phone,
            "license_number": pharmacy.license_number,
        },
    }


def _new_session(db: Session, staff: models.Staff) -> str:
    token = secrets.token_hex(32)
    now = datetime.now(timezone.utc)
    db.add(
        models.StaffSession(
            staff_id=staff.id,
            token_hash=_token_hash(token),
            created_at=now,
            expires_at=now + timedelta(hours=SESSION_HOURS),
            last_used_at=now,
        )
    )
    return token


def _revoke_all(db: Session, staff_id: int) -> None:
    now = datetime.now(timezone.utc)
    (
        db.query(models.StaffSession)
        .filter(models.StaffSession.staff_id == staff_id, models.StaffSession.revoked_at.is_(None))
        .update({models.StaffSession.revoked_at: now}, synchronize_session=False)
    )


def login(db: Session, username: str, password: str) -> dict:
    submitted = (username or "").strip()
    if login_is_limited(submitted):
        raise TooManyAttempts("Too many sign-in attempts. Wait and try again.")
    staff = (
        db.query(models.Staff)
        .options(joinedload(models.Staff.pharmacy))
        .filter(models.Staff.username == submitted)
        .first()
    )
    if not staff or not staff.is_active or not verify_password(password, staff.password_hash):
        note_login_failure(submitted)
        with business_transaction(db):
            # No username in the row: it may be a mistyped password.
            record_audit(db, "auth.login_failed", pharmacy_id=staff.pharmacy_id if staff else None, staff_id=None, entity_type="staff")
        raise ValueError("Username or password is incorrect")
    if staff.role != MANAGER_ROLE:
        raise ValueError("This sign-in is for the store manager")
    with business_transaction(db):
        if needs_rehash(staff.password_hash):
            staff.password_hash = hash_password(password)
            record_audit(db, "auth.password_rehashed", pharmacy_id=staff.pharmacy_id, staff_id=staff.id, entity_type="staff")
        now = datetime.now(timezone.utc)
        staff.last_login_at = now
        staff.updated_at = now
        recovery_code = None
        if db.query(models.ManagerRecovery.id).filter(models.ManagerRecovery.staff_id == staff.id).first() is None:
            recovery_code = _new_recovery_code(db, staff)
        token = _new_session(db, staff)
        record_audit(db, "auth.login", pharmacy_id=staff.pharmacy_id, staff_id=staff.id, entity_type="staff")
    body = {"token": token, **serialize_staff(staff)}
    if recovery_code:
        body["recovery_code"] = recovery_code
    return body


def staff_from_token(db: Session, token: str) -> models.Staff | None:
    if not token:
        return None
    session = (
        db.query(models.StaffSession)
        .options(joinedload(models.StaffSession.staff).joinedload(models.Staff.pharmacy))
        .filter(models.StaffSession.token_hash == _token_hash(token), models.StaffSession.revoked_at.is_(None))
        .first()
    )
    if not session or not session.staff or not session.staff.is_active:
        return None
    now = datetime.now(timezone.utc)
    if _aware(session.expires_at) < now:
        with business_transaction(db):
            session.revoked_at = now
        return None
    idle_from = session.last_used_at or session.created_at
    if idle_from and now - _aware(idle_from) > timedelta(hours=IDLE_HOURS):
        with business_transaction(db):
            session.revoked_at = now
        return None
    if session.last_used_at is None or now - _aware(session.last_used_at) > timedelta(minutes=1):
        with business_transaction(db):
            session.last_used_at = now
    return session.staff


def logout(db: Session, token: str) -> None:
    session = (
        db.query(models.StaffSession)
        .filter(models.StaffSession.token_hash == _token_hash(token), models.StaffSession.revoked_at.is_(None))
        .first()
    )
    if session:
        staff = session.staff
        with business_transaction(db):
            session.revoked_at = datetime.now(timezone.utc)
            record_audit(db, "auth.logout", pharmacy_id=staff.pharmacy_id if staff else None, staff_id=session.staff_id, entity_type="staff")


def setup_status(db: Session) -> dict:
    pharmacy = db.query(models.Pharmacy).order_by(models.Pharmacy.id).first()
    has_manager = (
        db.query(models.Staff.id).filter(models.Staff.role == MANAGER_ROLE, models.Staff.is_active.is_(True)).first()
        is not None
    )
    # Public endpoint: shop name only, nothing else.
    return {
        "needs_setup": not has_manager,
        "has_pharmacy": pharmacy is not None,
        "pharmacy_name": pharmacy.name if pharmacy else None,
    }


def ensure_default_manager(db: Session) -> None:
    """On an installed app with no manager yet, create the shop and its manager.

    Development and tests stay on the setup screen. An existing manager is left as-is.
    """
    from ..core.paths import is_production

    if not is_production():
        return
    if db.query(models.Staff.id).filter(models.Staff.role == MANAGER_ROLE, models.Staff.is_active.is_(True)).first():
        return
    with business_transaction(db):
        pharmacy = db.query(models.Pharmacy).order_by(models.Pharmacy.id).first()
        if pharmacy is None:
            pharmacy = models.Pharmacy(name="Shouabay Homepathic", address="Kachehrey Road Chiniot")
            db.add(pharmacy)
            db.flush()
            record_audit(db, "pharmacy.created", pharmacy_id=pharmacy.id, entity_type="pharmacy", entity_public_id=pharmacy.public_id)
        staff = models.Staff(
            pharmacy_id=pharmacy.id,
            full_name="Store manager",
            username=DEFAULT_MANAGER_USERNAME,
            password_hash=DEFAULT_MANAGER_HASH,
            role=MANAGER_ROLE,
            is_active=True,
        )
        db.add(staff)
        db.flush()
        record_audit(db, "auth.setup", pharmacy_id=pharmacy.id, staff_id=staff.id, entity_type="staff")


def first_run_setup(db: Session, payload) -> dict:
    """Create the manager (and the pharmacy, if none exists) with a password the manager chose.

    Allowed only while no active manager exists. There is no default account.
    """
    if not setup_status(db)["needs_setup"]:
        raise SetupError("This shop is already set up. Sign in instead.")
    username = payload.username.strip()
    if not username:
        raise SetupError("Choose a username")
    validate_new_password(payload.password)
    if db.query(models.Staff.id).filter(models.Staff.username == username).first():
        raise SetupError("That username is already taken")

    with business_transaction(db):
        pharmacy = db.query(models.Pharmacy).order_by(models.Pharmacy.id).first()
        if pharmacy is None:
            name = (payload.pharmacy_name or "").strip()
            if not name:
                raise SetupError("Enter the pharmacy name")
            pharmacy = models.Pharmacy(
                name=name,
                address=(payload.pharmacy_address or "").strip() or None,
                phone=(payload.pharmacy_phone or "").strip() or None,
                license_number=(payload.license_number or "").strip() or None,
            )
            db.add(pharmacy)
            db.flush()
            record_audit(db, "pharmacy.created", pharmacy_id=pharmacy.id, entity_type="pharmacy", entity_public_id=pharmacy.public_id)
        staff = models.Staff(
            pharmacy_id=pharmacy.id,
            full_name=(payload.full_name or "").strip() or "Store manager",
            username=username,
            password_hash=hash_password(payload.password),
            role=MANAGER_ROLE,
            is_active=True,
        )
        db.add(staff)
        db.flush()
        record_audit(db, "auth.setup", pharmacy_id=pharmacy.id, staff_id=staff.id, entity_type="staff")
        recovery_code = _new_recovery_code(db, staff)
        now = datetime.now(timezone.utc)
        staff.last_login_at = now
        staff.updated_at = now
        token = _new_session(db, staff)
        record_audit(db, "auth.login", pharmacy_id=pharmacy.id, staff_id=staff.id, entity_type="staff")
    db.refresh(staff)
    return {"token": token, "recovery_code": recovery_code, **serialize_staff(staff)}


def change_password(db: Session, token: str, current_password: str, new_password: str) -> dict:
    staff = staff_from_token(db, token)
    if not staff:
        raise ValueError("Sign in required")
    validate_new_password(new_password)
    if not verify_password(current_password, staff.password_hash):
        raise ValueError("Current password is incorrect")
    with business_transaction(db):
        now = datetime.now(timezone.utc)
        staff.password_hash = hash_password(new_password)
        staff.updated_at = now
        _revoke_all(db, staff.id)
        recovery_code = _new_recovery_code(db, staff)
        fresh = _new_session(db, staff)
        record_audit(db, "auth.password_changed", pharmacy_id=staff.pharmacy_id, staff_id=staff.id, entity_type="staff")
    return {"token": fresh, "recovery_code": recovery_code, **serialize_staff(staff)}


def recover_password(db: Session, username: str, recovery_code: str, new_password: str) -> dict:
    submitted = (username or "").strip()
    if login_is_limited(submitted):
        raise TooManyAttempts("Too many sign-in attempts. Wait and try again.")
    validate_new_password(new_password)
    staff = (
        db.query(models.Staff)
        .options(joinedload(models.Staff.pharmacy), joinedload(models.Staff.recovery))
        .filter(models.Staff.username == submitted, models.Staff.is_active.is_(True))
        .first()
    )
    row = staff.recovery if staff else None
    if not staff or staff.role != MANAGER_ROLE or row is None or row.used_at is not None or not verify_password(recovery_code or "", row.code_hash):
        note_login_failure(submitted)
        raise ValueError("Username or recovery code is incorrect")
    with business_transaction(db):
        now = datetime.now(timezone.utc)
        row.used_at = now
        staff.password_hash = hash_password(new_password)
        staff.updated_at = now
        staff.last_login_at = now
        _revoke_all(db, staff.id)
        rotated = _new_recovery_code(db, staff)
        token = _new_session(db, staff)
        record_audit(db, "auth.password_recovered", pharmacy_id=staff.pharmacy_id, staff_id=staff.id, entity_type="staff")
    return {"token": token, "recovery_code": rotated, **serialize_staff(staff)}
