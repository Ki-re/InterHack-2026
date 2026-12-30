from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas.regional_dashboard import RegionalDashboardResponse
from app.services.auth import REGIONAL_MANAGER, Staff, forbidden_exception, get_current_staff
from app.services.regional_dashboard import get_regional_dashboard

router = APIRouter(prefix="/regional-dashboard", tags=["regional-dashboard"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]
StaffDep = Annotated[Staff, Depends(get_current_staff)]


@router.get("", response_model=RegionalDashboardResponse)
async def read_regional_dashboard(
    session: SessionDep,
    staff: StaffDep,
    ccaa: str | None = Query(default=None),
) -> RegionalDashboardResponse:
    if staff.role != REGIONAL_MANAGER:
        raise forbidden_exception()
    return await get_regional_dashboard(session, ccaa_filter=ccaa)
