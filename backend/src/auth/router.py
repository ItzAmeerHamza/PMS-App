from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from ..core.database import get_db
from . import schemas, service

router = APIRouter(prefix="/auth", tags=["auth"])


def _bearer_token(request: Request) -> str:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Sign in required")
    return header.split(" ", 1)[1].strip()


@router.get("/setup", response_model=schemas.SetupStatus)
def setup_status(db: Session = Depends(get_db)):
    return service.setup_status(db)


@router.post("/setup", response_model=schemas.LoginOut, status_code=201)
def first_run_setup(payload: schemas.SetupIn, db: Session = Depends(get_db)):
    try:
        return service.first_run_setup(db, payload)
    except service.SetupError as exc:
        db.rollback()
        status = 409 if "already set up" in str(exc) else 400
        raise HTTPException(status_code=status, detail=str(exc))


@router.post("/login", response_model=schemas.LoginOut)
def login(payload: schemas.LoginIn, db: Session = Depends(get_db)):
    try:
        return service.login(db, payload.username, payload.password)
    except service.TooManyAttempts as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@router.post("/change-password", response_model=schemas.LoginOut)
def change_password(payload: schemas.PasswordChange, request: Request, db: Session = Depends(get_db)):
    try:
        return service.change_password(db, _bearer_token(request), payload.current_password, payload.new_password)
    except service.SetupError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except ValueError as exc:
        status = 401 if str(exc) == "Sign in required" else 400
        raise HTTPException(status_code=status, detail=str(exc))


@router.post("/recover", response_model=schemas.LoginOut)
def recover(payload: schemas.RecoverIn, db: Session = Depends(get_db)):
    try:
        return service.recover_password(db, payload.username, payload.recovery_code, payload.new_password)
    except service.TooManyAttempts as exc:
        raise HTTPException(status_code=429, detail=str(exc))
    except service.SetupError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@router.get("/me", response_model=schemas.StaffOut)
def me(request: Request, db: Session = Depends(get_db)):
    staff = service.staff_from_token(db, _bearer_token(request))
    if not staff:
        raise HTTPException(status_code=401, detail="Sign in required")
    return service.serialize_staff(staff)


@router.post("/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)):
    token = request.headers.get("authorization", "")
    if token.lower().startswith("bearer "):
        service.logout(db, token.split(" ", 1)[1].strip())
