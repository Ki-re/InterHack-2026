import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings, jwt_secret_is_weak
from app.core.rate_limit import rate_limit
from app.db import get_session
from app.schemas.auth import AuthCredentials, SessionResponse, StaffUser, TokenResponse
from app.services.auth import (
    DuplicateEmailError,
    Staff,
    authenticate_user,
    create_access_token,
    create_user,
    find_staff,
    get_current_staff,
    staff_matches,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]
CurrentStaffDep = Annotated[Staff, Depends(get_current_staff)]


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(payload: AuthCredentials, session: SessionDep) -> TokenResponse:
    # Accounts for staff addresses are opened by the owner, with scripts/create_account.py.
    if not get_settings().registration_enabled or await staff_matches(session, payload.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Registration is disabled.",
        )
    try:
        user = await create_user(session, payload.email, payload.password)
    except DuplicateEmailError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered.",
        ) from None

    return TokenResponse(access_token=create_access_token(user), user=user)


def _staff_user(staff: Staff) -> StaffUser:
    return StaffUser(
        id=staff.user.id,
        email=staff.user.email,
        created_at=staff.user.created_at,
        role=staff.role,
        agent_id=staff.agent_id,
        name=staff.name,
    )


@router.post("/login", response_model=SessionResponse, dependencies=[Depends(rate_limit)])
async def login(payload: AuthCredentials, session: SessionDep) -> SessionResponse:
    if jwt_secret_is_weak(get_settings().jwt_secret_key):
        logger.error("Sign-in is off: JWT_SECRET_KEY needs a random value of 32 characters or more.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Sign-in is not configured.",
        )
    user = await authenticate_user(session, payload.email, payload.password)
    staff = None if user is None else await find_staff(session, user)
    if staff is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return SessionResponse(access_token=create_access_token(user), user=_staff_user(staff))


@router.get("/me", response_model=StaffUser)
async def me(staff: CurrentStaffDep) -> StaffUser:
    return _staff_user(staff)
