"""Pins the KPI formula. kpi_vectors.json is also read by the front-end tests."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.models.regional_dashboard import RegionalAlert
from app.services.regional_dashboard import _calculate_kpis

VECTORS = json.loads((Path(__file__).parent / "kpi_vectors.json").read_text(encoding="utf-8"))

CREATED = datetime(2020, 1, 6, tzinfo=UTC)
PAST = datetime(2000, 1, 1, tzinfo=UTC)
FUTURE = datetime(2999, 1, 1, tzinfo=UTC)


def build_alerts(case):
    """The first `high` pending alerts are high risk, the first `overdue` are past due.

    Closed alerts are high risk and past due, so that counting one of them shows.
    Response times are spread in +1h and -1h pairs (an odd last one gets 0): their mean is
    `responseHours`, their maximum and their first value are not.
    """
    pending = case["total"] - case["attended"] - case["dismissed"]
    assert 0 <= case["high"] <= pending and 0 <= case["overdue"] <= pending
    alerts = [
        RegionalAlert(
            status="pending",
            risk_level="high" if i < case["high"] else "medium",
            created_at=CREATED,
            due_at=PAST if i < case["overdue"] else FUTURE,
        )
        for i in range(pending)
    ]
    for status, count in (("attended", case["attended"]), ("dismissed", case["dismissed"])):
        alerts += [
            RegionalAlert(
                status=status,
                risk_level="high",
                created_at=CREATED,
                due_at=PAST,
                attended_at=CREATED
                + timedelta(
                    hours=case["responseHours"] + (0 if i == count - 1 and count % 2 else (-1) ** i)
                )
                if status == "attended"
                else None,
            )
            for i in range(count)
        ]
    return alerts


@pytest.mark.parametrize("case", VECTORS, ids=[str(i) for i in range(len(VECTORS))])
def test_calculate_kpis(case):
    kpis = _calculate_kpis(build_alerts(case)).model_dump(by_alias=True)

    assert {key: kpis[key] for key in case["expected"]} == case["expected"]
    assert kpis["totalAlerts"] == case["total"]
    assert kpis["attendedAlerts"] == case["attended"]
    assert kpis["dismissedAlerts"] == case["dismissed"]
    assert kpis["pendingAlerts"] == case["total"] - case["attended"] - case["dismissed"]
    assert kpis["highRiskBacklog"] == case["high"]
    assert kpis["overdueFollowups"] == case["overdue"]
    assert kpis["averageResponseHours"] == case["responseHours"]


def test_average_response_hours_keeps_one_decimal():
    alerts = [
        RegionalAlert(
            status="attended",
            created_at=CREATED,
            due_at=CREATED,
            attended_at=CREATED + timedelta(hours=hours),
        )
        for hours in (1, 1, 2)
    ]

    assert _calculate_kpis(alerts).average_response_hours == 1.3
