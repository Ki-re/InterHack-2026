from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.schemas.agents import AgentResponse
from app.services.agents import get_agents
from app.services.auth import Staff, get_current_staff

router = APIRouter(prefix="/agents", tags=["agents"])

SessionDep = Annotated[AsyncSession, Depends(get_session)]
StaffDep = Annotated[Staff, Depends(get_current_staff)]


@router.get("", response_model=list[AgentResponse])
async def read_agents(session: SessionDep, staff: StaffDep) -> list[AgentResponse]:
    # A manager has no agent_id and gets everybody.
    return await get_agents(session, agent_id=staff.agent_id)
