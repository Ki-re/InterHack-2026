"""The daily job keeps one unread notification per unresolved alert."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.models.notification import Notification
from app.services import notification as service

# The invented database of conftest.py has two pending high-risk alerts: 1 (agent 1)
# and 5 (agent 2), each with one unread notice whose body is "Invented".


@pytest.fixture
def sessions(db_client, tmp_path, monkeypatch):
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}", poolclass=NullPool
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(service, "async_session_factory", factory)
    yield factory
    asyncio.run(engine.dispose())


@pytest.fixture(autouse=True)
def as_manager(db_client, sign_in):
    db_client.headers.update(sign_in("manager@example.test"))


def _run_job():
    asyncio.run(service.run_daily_notifications())


def _execute(sessions, statement):
    async def go():
        async with sessions() as session:
            await session.execute(statement)
            await session.commit()

    asyncio.run(go())


def _a_day_passes(sessions):
    """created_at comes from the database clock, so age the rows instead of faking time."""
    _execute(sessions, update(Notification).values(
        created_at=func.datetime(Notification.created_at, "-1 day")))


def _rows(sessions, alert_id):
    async def go():
        async with sessions() as session:
            result = await session.execute(
                select(Notification).where(Notification.alert_id == alert_id)
                .order_by(Notification.id))
            return result.scalars().all()

    return asyncio.run(go())


def _listed(db_client, agent_id):
    return db_client.get("/notifications", params={"agent_id": agent_id}).json()


def test_runs_on_different_days_keep_one_unread_row(db_client, sessions):
    for _ in range(3):
        _execute(sessions, update(Notification).values(body="stale"))
        _a_day_passes(sessions)
        _run_job()

    for agent_id, alert_id in ((1, "1"), (2, "5")):
        (row,) = _rows(sessions, alert_id)
        assert row.read_at is None
        assert "dies amb" in row.body
        assert [item["id"] for item in _listed(db_client, agent_id)] == [row.id]


def test_an_alert_without_a_notice_gets_one(sessions):
    _execute(sessions, Notification.__table__.delete())
    _run_job()
    _run_job()

    assert [len(_rows(sessions, alert_id)) for alert_id in ("1", "5")] == [1, 1]


def test_after_a_read_a_new_row_waits_for_a_later_day(db_client, sessions):
    _execute(sessions, update(Notification).values(read_at=datetime.now(UTC)))
    _run_job()
    assert len(_rows(sessions, "1")) == 1

    _a_day_passes(sessions)
    _run_job()

    old, new = _rows(sessions, "1")
    assert old.read_at is not None
    (item,) = _listed(db_client, 1)
    assert (item["id"], item["read_at"]) == (new.id, None)


def test_old_unread_duplicates_do_not_hide_a_newer_read_notice(db_client, sessions):
    now = datetime.now(UTC)

    async def seed():
        async with sessions() as session:
            await session.execute(Notification.__table__.delete())
            for agent_id, alert_id in ((1, "1"), (2, "5")):
                session.add_all(
                    Notification(agent_id=agent_id, alert_id=alert_id, title="Old", body="Old",
                                 created_at=now - timedelta(days=age))
                    for age in range(50, 0, -1))
                session.add(Notification(agent_id=agent_id, alert_id=alert_id, title="Read",
                                         body="Read", created_at=now, read_at=now))
            await session.commit()

    asyncio.run(seed())
    _run_job()

    assert [row.body for row in _rows(sessions, "1")] == ["Old"] * 50 + ["Read"]
    assert [item["title"] for item in _listed(db_client, 1)] == ["Read"]

    _a_day_passes(sessions)
    _run_job()
    _a_day_passes(sessions)
    _run_job()

    for agent_id, alert_id in ((1, "1"), (2, "5")):
        rows = _rows(sessions, alert_id)
        assert len(rows) == 52  # nothing deleted, one row added
        assert [row.body for row in rows[:51]] == ["Old"] * 50 + ["Read"]
        (item,) = _listed(db_client, agent_id)
        assert (item["id"], item["read_at"]) == (rows[-1].id, None)


def test_list_puts_unread_first(db_client, sessions):
    async def seed():
        async with sessions() as session:
            session.add(Notification(id=10, agent_id=1, alert_id="4", title="Newer, read",
                                     body="Invented", created_at=datetime.now(UTC) + timedelta(days=1),
                                     read_at=datetime.now(UTC)))
            await session.commit()

    asyncio.run(seed())

    assert [item["id"] for item in _listed(db_client, 1)] == [1, 10]


def test_attended_and_dismissed_alerts_give_no_notice(db_client, sessions):
    async def seed():
        async with sessions() as session:
            session.add_all([
                Notification(id=20, agent_id=1, alert_id="2", title="Attended notice", body="Should hide"),
                Notification(id=21, agent_id=1, alert_id="3", title="Dismissed notice", body="Should hide"),
            ])
            await session.commit()

    asyncio.run(seed())
    assert [item["alert_id"] for item in _listed(db_client, 1)] == ["1"]


def test_interleaved_two_workers_create_only_one_unread_row(sessions):
    _execute(sessions, Notification.__table__.delete())

    orig_newest = service._newest_notification
    entered = 0
    both_ready = asyncio.Event()

    async def barrier_newest(session, agent_id, alert_id):
        nonlocal entered
        res = await orig_newest(session, agent_id, alert_id)
        if alert_id == "1":
            entered += 1
            if entered >= 2:
                both_ready.set()
            try:
                await asyncio.wait_for(both_ready.wait(), timeout=0.4)
            except asyncio.TimeoutError:
                pass
        return res

    async def run_both():
        await asyncio.gather(
            service.run_daily_notifications(),
            service.run_daily_notifications(),
        )

    service._newest_notification = barrier_newest
    try:
        asyncio.run(run_both())
    finally:
        service._newest_notification = orig_newest

    assert len(_rows(sessions, "1")) == 1
    assert len(_rows(sessions, "5")) == 1


def test_lock_busy_logs_and_does_not_raise(sessions, monkeypatch, caplog):
    monkeypatch.setattr(service, "_SQLITE_BUSY_TIMEOUT_MS", 50)

    async def hold_and_call():
        async with sessions() as holder:
            conn = await holder.connection()
            await conn.exec_driver_sql("BEGIN IMMEDIATE")
            try:
                await service.run_daily_notifications()
            finally:
                await holder.rollback()

    with caplog.at_level("WARNING"):
        asyncio.run(hold_and_call())

    assert "busy" in caplog.text.lower() or "locked" in caplog.text.lower()


def test_non_lock_operational_error_raises_out_of_job(sessions):
    _execute(sessions, text("DROP TABLE notifications"))
    with pytest.raises(OperationalError, match="no such table"):
        _run_job()
