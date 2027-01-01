from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas.alerts import SalesAlertResponse
from app.services.alerts import get_alerts
from app.services.auth import SALES_DELEGATE, Staff, get_current_staff, require_own_agent

router = APIRouter(prefix="/alerts", tags=["alerts"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]
StaffDep = Annotated[Staff, Depends(get_current_staff)]


@router.get("", response_model=list[SalesAlertResponse])
async def read_alerts(
    session: SessionDep,
    staff: StaffDep,
    agent_id: int | None = Query(default=None, description="Filter alerts by sales agent ID"),
) -> list[SalesAlertResponse]:
    if staff.role == SALES_DELEGATE:
        if agent_id is None:
            agent_id = staff.agent_id
        require_own_agent(staff, agent_id)
    return await get_alerts(session, agent_id=agent_id)

