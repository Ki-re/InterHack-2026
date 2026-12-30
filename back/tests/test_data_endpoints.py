"""Pins the shape and filters of the data endpoints the front end reads."""

import asyncio
from types import SimpleNamespace

import pytest
from sqlalchemy import update

from app.db import get_session
from app.main import app
from app.models.regional_dashboard import RegionalAlert
from app.services.regional_dashboard import _reference_date

AGENT_KEYS = {"id", "name", "email", "zone", "managerId"}
ALERT_KEYS = {
    "id", "clientName", "riskLevel", "churnProbability", "purchasePropensity", "customerValue",
    "explanation", "churnType", "status", "interactions", "events", "dismissReason",
    "dismissedAt", "alertContextJson", "predictedNextPurchase", "lastOrderDate",
}
NOTIFICATION_KEYS = {"id", "agent_id", "alert_id", "title", "body", "created_at", "read_at"}

DASHBOARD_KEYS = {"generatedAt", "kpis", "regions", "underperformers", "referenceDate"}
KPI_KEYS = {
    "totalAlerts", "pendingAlerts", "attendedAlerts", "dismissedAlerts", "attendedRate",
    "dismissalRate", "highRiskBacklog", "overdueFollowups", "averageResponseHours",
    "executionScore", "status",
}
REGION_KEYS = {"id", "slug", "name", "kpis", "managers", "ccaaKpis"}
CCAA_KEYS = {"codCcaa", "kpis"}
MANAGER_KEYS = {"id", "name", "email", "kpis", "agents"}
DASHBOARD_AGENT_KEYS = {"id", "name", "email", "codCcaa", "kpis", "clients"}
CLIENT_KEYS = {"id", "name", "customerValue", "segment", "codCcaa", "kpis", "alerts"}
DASHBOARD_ALERT_KEYS = {
    "id", "status", "riskLevel", "churnProbability", "purchasePropensity", "estimatedValue",
    "createdAt", "dueAt", "attendedAt", "dismissedAt", "lastOrderDate", "predictedNextPurchase",
}
UNDERPERFORMER_KEYS = {
    "level", "id", "name", "parentName", "regionSlug", "executionScore", "pendingAlerts",
    "highRiskBacklog", "overdueFollowups",
}


@pytest.fixture(autouse=True)
def as_manager(db_client, sign_in):
    db_client.headers.update(sign_in("manager@example.test"))


def get(client, url):
    response = client.get(url)
    assert response.status_code == 200
    return response.json()


def assert_keys(items, keys):
    assert items, "nothing to check"
    for item in items:
        assert set(item) == keys


def test_health(db_client):
    assert get(db_client, "/health") == {"status": "ok"}


def test_agents(db_client):
    agents = get(db_client, "/agents")
    assert_keys(agents, AGENT_KEYS)
    assert [agent["id"] for agent in agents] == [1, 2]


def test_alerts_filtered_by_agent(db_client):
    everything = get(db_client, "/alerts")
    assert_keys(everything, ALERT_KEYS)
    assert {alert["id"] for alert in everything} == {"1", "2", "3", "4", "5", "6"}
    for agent_id, ids in ((1, {"1", "2", "3", "4"}), (2, {"5", "6"})):
        alerts = get(db_client, f"/alerts?agent_id={agent_id}")
        assert_keys(alerts, ALERT_KEYS)
        assert {alert["id"] for alert in alerts} == ids


def test_notifications_filtered_by_agent(db_client):
    for agent_id in (1, 2):
        notifications = get(db_client, f"/notifications?agent_id={agent_id}")
        assert_keys(notifications, NOTIFICATION_KEYS)
        assert [item["id"] for item in notifications] == [agent_id]


def test_regional_dashboard(db_client):
    body = get(db_client, "/regional-dashboard")
    assert set(body) == DASHBOARD_KEYS
    regions = body["regions"]
    managers = [manager for region in regions for manager in region["managers"]]
    agents = [agent for manager in managers for agent in manager["agents"]]
    clients = [client for agent in agents for client in agent["clients"]]
    ccaa = [entry for region in regions for entry in region["ccaaKpis"]]

    assert_keys(regions, REGION_KEYS)
    assert_keys(ccaa, CCAA_KEYS)
    assert_keys(managers, MANAGER_KEYS)
    assert_keys(agents, DASHBOARD_AGENT_KEYS)
    assert_keys(clients, CLIENT_KEYS)
    assert_keys([a for client in clients for a in client["alerts"]], DASHBOARD_ALERT_KEYS)
    assert_keys(body["underperformers"], UNDERPERFORMER_KEYS)
    assert_keys(
        [body["kpis"]] + [item["kpis"] for item in regions + ccaa + managers + agents + clients],
        KPI_KEYS,
    )
    assert body["kpis"]["totalAlerts"] == 6
    assert {client["id"]: client["codCcaa"] for client in clients} == {1: "09", 2: None, 3: "10"}
    assert body["referenceDate"] is None  # no seeded alert has a context


def test_regional_dashboard_carries_the_dates(db_client):
    async def add_dates():
        async for session in app.dependency_overrides[get_session]():
            await session.execute(
                update(RegionalAlert).where(RegionalAlert.id == 1).values(
                    last_order_date="2025-11-14",
                    predicted_next_purchase="2025-12-17",
                    alert_context_json='{"inference_reference_date": "2025-12-29"}',
                )
            )
            await session.commit()

    asyncio.run(add_dates())
    body = get(db_client, "/regional-dashboard")
    alert = next(
        alert
        for region in body["regions"]
        for manager in region["managers"]
        for agent in manager["agents"]
        for client in agent["clients"]
        for alert in client["alerts"]
        if alert["id"] == 1
    )
    assert alert["lastOrderDate"] == "2025-11-14"
    assert alert["predictedNextPurchase"] == "2025-12-17"
    assert body["referenceDate"] == "2025-12-29"


def test_reference_date_is_the_latest_valid_one():
    def alerts(*contexts):
        return [SimpleNamespace(alert_context_json=context) for context in contexts]

    invalid = (
        None, "", "not json", "[1]", "{}",
        '{"inference_reference_date": ""}',
        '{"inference_reference_date": 20251231}',
        '{"inference_reference_date": "soon"}',
    )
    assert _reference_date(alerts(*invalid)) is None
    valid = (
        '{"inference_reference_date": "2025-12-29"}',
        '{"inference_reference_date": "2025-11-30"}',
    )
    assert _reference_date(alerts(*valid, *invalid)) == "2025-12-29"
