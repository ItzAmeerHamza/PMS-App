"""Owners, shops, and device credentials."""

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models
from ..auth import tokens
from ..config import get_settings
from ..sync.service import ensure_state_row

MIN_OWNER_PASSWORD = 12


class AccountError(ValueError):
    pass


def audit(db: Session, action: str, *, actor_type: str, actor_id=None, shop_id=None, entity_type=None, entity_id=None):
    db.add(models.AuditLog(action=action, actor_type=actor_type, actor_id=str(actor_id) if actor_id else None,
                           shop_id=shop_id, entity_type=entity_type, entity_id=str(entity_id) if entity_id else None))


def create_owner(db: Session, email: str, password: str) -> models.Owner:
    email = email.strip().lower()
    if "@" not in email:
        raise AccountError("Enter a valid email address")
    if len(password) < MIN_OWNER_PASSWORD:
        raise AccountError(f"Owner password must be at least {MIN_OWNER_PASSWORD} characters")
    if db.scalars(select(models.Owner).where(models.Owner.email == email)).first():
        raise AccountError("An owner with this email already exists")
    owner = models.Owner(email=email, password_hash=tokens.hash_password(password))
    db.add(owner)
    db.flush()
    audit(db, "owner.created", actor_type="system", entity_type="owner", entity_id=owner.id)
    db.commit()
    return owner


def owner_login(db: Session, email: str, password: str) -> tuple[str, datetime]:
    """A correct password starts the owner session. No second code is required."""
    email = email.strip().lower()
    owner = db.scalars(select(models.Owner).where(models.Owner.email == email)).first()
    if owner is None or not owner.is_active or not tokens.verify_password(password, owner.password_hash):
        audit(db, "owner.login_failed", actor_type="owner")
        db.commit()
        raise AccountError("Email or password is incorrect")
    token, token_hash = tokens.new_owner_token()
    expires = datetime.now(timezone.utc) + timedelta(hours=get_settings().owner_session_hours)
    db.add(models.OwnerSession(token_hash=token_hash, owner_id=owner.id, expires_at=expires))
    audit(db, "owner.login", actor_type="owner", actor_id=owner.id)
    db.commit()
    return token, expires


def owner_logout(db: Session, token: str) -> None:
    session = db.get(models.OwnerSession, tokens.sha256_hex(token))
    if session:
        db.delete(session)
        db.commit()


def register_shop(db: Session, owner: models.Owner, shop_id: uuid.UUID, name: str) -> models.Shop:
    """shop_id is the desktop pharmacy's public_id (shown on the desktop during activation)."""
    if db.get(models.Shop, shop_id) is not None:
        raise AccountError("This shop is already registered")
    shop = models.Shop(id=shop_id, name=name.strip())
    db.add(shop)
    db.flush()
    ensure_state_row(db, shop_id)
    audit(db, "shop.registered", actor_type="owner", actor_id=owner.id, shop_id=shop_id, entity_type="shop", entity_id=shop_id)
    db.commit()
    return shop


def issue_device(db: Session, owner: models.Owner, shop_id: uuid.UUID, label: str | None) -> tuple[models.ShopDevice, str]:
    """Returns the device and its token. The token is shown once; only its hash is stored."""
    shop = db.get(models.Shop, shop_id)
    if shop is None or shop.disabled_at is not None:
        raise AccountError("Shop not found")
    device_id = uuid.uuid4()
    token, secret_hash = tokens.new_device_token(device_id)
    device = models.ShopDevice(id=device_id, shop_id=shop_id, label=(label or "").strip() or None, secret_hash=secret_hash)
    db.add(device)
    audit(db, "device.issued", actor_type="owner", actor_id=owner.id, shop_id=shop_id, entity_type="device", entity_id=device_id)
    db.commit()
    return device, token


def revoke_device(db: Session, owner: models.Owner, device_id: uuid.UUID) -> models.ShopDevice:
    device = db.get(models.ShopDevice, device_id)
    if device is None:
        raise AccountError("Device not found")
    if device.revoked_at is None:
        device.revoked_at = datetime.now(timezone.utc)
        audit(db, "device.revoked", actor_type="owner", actor_id=owner.id, shop_id=device.shop_id,
              entity_type="device", entity_id=device_id)
        db.commit()
    return device
