"""A temporary SQLite database with invented rows, for tests that read data."""

import asyncio
import secrets
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.db import Base, get_session
from app.main import app  # also registers every model on Base
from app.models.notification import Notification
from app.models.regional_dashboard import (
    Client,
    Region,
    RegionalAlert,
    RegionalManager,
    SalesAgent,
)
from app.services.auth import create_access_token, create_user

CREATED = datetime(2020, 1, 6, 8, tzinfo=UTC)


def _alert(id, client_id, status="pending", risk="medium", **extra):
    return RegionalAlert(
        id=id,
        client_id=client_id,
        status=status,
        risk_level=risk,
        churn_probability=60,
        purchase_propensity=40,
        estimated_value=1000.0,
        created_at=CREATED,
        due_at=datetime(2020, 1, 11, tzinfo=UTC),
        **extra,
    )


def _rows():
    return [
        Region(id=1, slug="north", name="Invented Region"),
        RegionalManager(id=1, region_id=1, name="Manager One", email="manager@example.test"),
        SalesAgent(id=1, manager_id=1, name="Agent One", email="one@example.test", cod_ccaa="09"),
        SalesAgent(id=2, manager_id=1, name="Agent Two", email="two@example.test", cod_ccaa="10"),
        Client(id=1, agent_id=1, name="Clinic A", customer_value="high", segment="clinic",
               comunidad_autonoma="Cataluña"),
        Client(id=2, agent_id=1, name="Clinic B", customer_value="low", segment="clinic"),
        Client(id=3, agent_id=2, name="Clinic C", customer_value="medium", segment="clinic",
               comunidad_autonoma="Comunitat Valenciana"),
        _alert(1, 1, risk="high",
               interactions_json='[{"id": "i1", "channel": "phone"}]',
               events_json='[{"id": "e1", "type": "reopened"}]'),
        _alert(2, 1, status="attended", attended_at=datetime(2020, 1, 7, 8, tzinfo=UTC)),
        _alert(3, 2, status="dismissed", dismissed_at=datetime(2020, 1, 8, tzinfo=UTC),
               dismiss_reason="Invented reason"),
        _alert(4, 2, risk="low"),
        _alert(5, 3, risk="high"),
        _alert(6, 3),
        Notification(id=1, agent_id=1, alert_id="1", title="Notice one", body="Invented"),
        Notification(id=2, agent_id=2, alert_id="5", title="Notice two", body="Invented"),
    ]


@pytest.fixture
def db_client(tmp_path, monkeypatch):
    # Sign-in is off with the default secret.
    monkeypatch.setenv("JWT_SECRET_KEY", secrets.token_hex(32))
    get_settings.cache_clear()
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}", poolclass=NullPool
    )
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def seed():
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        async with sessions() as session:
            session.add_all(_rows())
            await session.commit()

    async def override():
        async with sessions() as session:
            yield session

    asyncio.run(seed())
    app.dependency_overrides[get_session] = override
    yield TestClient(app)  # no context manager: skips lifespan and its notification job
    del app.dependency_overrides[get_session]
    asyncio.run(engine.dispose())
    get_settings.cache_clear()


@pytest.fixture
def run_db(db_client):
    """Runs `await work(session)` on the temporary database."""

    def run(work):
        async def go():
            async for session in app.dependency_overrides[get_session]():
                return await work(session)

        return asyncio.run(go())

    return run


@pytest.fixture
def sign_in(run_db):
    """Makes an account for an address and returns its bearer header."""

    def headers(email):
        password = secrets.token_urlsafe(12)
        user = run_db(lambda session: create_user(session, email, password))
        return {"Authorization": f"Bearer {create_access_token(user)}"}

    return headers
