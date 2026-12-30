from __future__ import annotations

import logging
import sqlite3
from datetime import UTC, datetime, timedelta

from sqlalchemy import String, and_, cast, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AsyncSessionLocal as async_session_factory
from app.models.notification import Notification
from app.models.regional_dashboard import Client, RegionalAlert, SalesAgent

logger = logging.getLogger(__name__)

_HIGH_RISK_THRESHOLD_DAYS = 2
_SQLITE_BUSY_TIMEOUT_MS = 5000
_SQLITE_LOCK_CODES = (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED)
# The job and the list must agree on which row is the newest; id breaks same-second ties.
_NEWEST_FIRST = (Notification.created_at.desc(), Notification.id.desc())


def _is_lock_error(exc: OperationalError) -> bool:
    orig = exc.orig
    code = getattr(orig, "sqlite_errorcode", None)
    if isinstance(code, int) and (code & 0xFF) in _SQLITE_LOCK_CODES:
        return True
    msg = str(orig or exc).lower()
    return "database is locked" in msg or "database table is locked" in msg


async def get_notifications_for_agent(session: AsyncSession, agent_id: int) -> list[Notification]:
    """The newest notification of each pending alert. Older and non-pending rows are omitted."""
    ranked = (
        select(
            Notification.id,
            func.row_number()
            .over(partition_by=Notification.alert_id, order_by=_NEWEST_FIRST)
            .label("rank"),
        )
        .join(RegionalAlert, cast(RegionalAlert.id, String) == Notification.alert_id)
        .where(Notification.agent_id == agent_id, RegionalAlert.status == "pending")
        .subquery()
    )
    result = await session.execute(
        select(Notification)
        .join(ranked, and_(Notification.id == ranked.c.id, ranked.c.rank == 1))
        .order_by(Notification.read_at.is_(None).desc(), Notification.created_at.desc())
    )
    return list(result.scalars().all())


async def mark_notification_read(session: AsyncSession, notification_id: int, agent_id: int) -> Notification | None:
    notif = await session.get(Notification, notification_id)
    if notif is None or notif.agent_id != agent_id:
        return None
    if notif.read_at is None:
        notif.read_at = datetime.now(UTC)
        await session.commit()
        await session.refresh(notif)
    return notif


async def mark_all_read(session: AsyncSession, agent_id: int) -> int:
    result = await session.execute(
        select(Notification).where(
            and_(Notification.agent_id == agent_id, Notification.read_at.is_(None))
        )
    )
    unread = list(result.scalars().all())
    now = datetime.now(UTC)
    for n in unread:
        n.read_at = now
    await session.commit()
    return len(unread)


async def _newest_notification(session: AsyncSession, agent_id: int, alert_id: str) -> Notification | None:
    result = await session.execute(
        select(Notification)
        .where(and_(Notification.agent_id == agent_id, Notification.alert_id == alert_id))
        .order_by(*_NEWEST_FIRST)
        .limit(1)
    )
    return result.scalar_one_or_none()


async def run_daily_notifications() -> None:
    """Creates reminder notifications for high-priority unresolved alerts older than 2 days.
    Scoped per sales agent using real DB data."""
    threshold = datetime.now(UTC) - timedelta(days=_HIGH_RISK_THRESHOLD_DAYS)

    try:
        async with async_session_factory() as session:
            conn = await session.connection()
            if conn.dialect.name == "sqlite":
                await conn.exec_driver_sql(f"PRAGMA busy_timeout = {_SQLITE_BUSY_TIMEOUT_MS}")
                await conn.exec_driver_sql("BEGIN IMMEDIATE")

            result = await session.execute(
                select(RegionalAlert, Client, SalesAgent)
                .join(Client, RegionalAlert.client_id == Client.id)
                .join(SalesAgent, Client.agent_id == SalesAgent.id)
                .where(
                    and_(
                        RegionalAlert.status == "pending",
                        RegionalAlert.risk_level == "high",
                        RegionalAlert.created_at <= threshold,
                    )
                )
            )
            rows = result.all()

            if not rows:
                await session.rollback()
                return

            for alert, client, agent in rows:
                alert_id_str = str(alert.id)
                days_old = (datetime.now(UTC) - alert.created_at.replace(tzinfo=UTC)).days
                body = (
                    f"El client {client.name} porta {days_old} dies amb "
                    f"una alerta d'alt risc sense resoldre. Revisa i gestiona l'alerta."
                )
                newest = await _newest_notification(session, agent.id, alert_id_str)
                if newest is not None:
                    if newest.read_at is None:
                        newest.body = body
                        continue
                    if newest.created_at.date() >= datetime.now(UTC).date():
                        continue

                notif = Notification(
                    agent_id=agent.id,
                    alert_id=alert_id_str,
                    title=f"⚠️ Alerta prioritat alta: {client.name}",
                    body=body,
                )
                session.add(notif)

            await session.commit()
            logger.info("Notification job completed: %d stale alerts processed", len(rows))
    except OperationalError as exc:
        if not _is_lock_error(exc):
            raise
        logger.warning("Notification job skipped because database lock was busy: %s", exc)
