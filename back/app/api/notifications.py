from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas.notification import NotificationOut
from app.services.auth import SALES_DELEGATE, Staff, get_current_staff, require_own_agent
from app.services.notification import (
    get_notifications_for_agent,
    mark_all_read,
    mark_notification_read,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])

StaffDep = Annotated[Staff, Depends(get_current_staff)]

@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    session: Annotated[AsyncSession, Depends(get_session)],
    staff: StaffDep,
    agent_id: int = Query(..., description="Sales agent ID"),
) -> list:
    if staff.role == SALES_DELEGATE:
        require_own_agent(staff, agent_id)
    return await get_notifications_for_agent(session, agent_id)


@router.patch("/{notification_id}/read", response_model=NotificationOut)
async def read_notification(
    notification_id: int,
    session: Annotated[AsyncSession, Depends(get_session)],
    staff: StaffDep,
    agent_id: int = Query(..., description="Sales agent ID"),
) -> object:
    require_own_agent(staff, agent_id)
    notif = await mark_notification_read(session, notification_id, agent_id)
    if notif is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return notif


@router.patch("/read-all", response_model=dict)
async def read_all_notifications(
    session: Annotated[AsyncSession, Depends(get_session)],
    staff: StaffDep,
    agent_id: int = Query(..., description="Sales agent ID"),
) -> dict:
    require_own_agent(staff, agent_id)
    count = await mark_all_read(session, agent_id)
    return {"marked_read": count}
