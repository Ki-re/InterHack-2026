"""Who may sign in, and what each role may read and change."""

import secrets
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import delete, update

from app.core import rate_limit
from app.core.config import get_settings
from app.models.regional_dashboard import RegionalManager, SalesAgent
from app.models.user import User
from app.services.auth import (
    _json_b64encode,
    _sign,
    create_access_token,
    create_user,
    get_user_by_email,
    hash_password,
    providers_allowed,
)

DELEGATE = "one@example.test"
MANAGER = "manager@example.test"
OUTSIDER = "new@example.test"
GETS = ["/agents", "/alerts", "/notifications?agent_id=1", "/regional-dashboard"]
PATCHES = ["/notifications/1/read?agent_id=1", "/notifications/read-all?agent_id=1"]
CALLS = [("GET", url) for url in GETS] + [("PATCH", url) for url in PATCHES]


@pytest.fixture(autouse=True)
def env(db_client, monkeypatch):
    def set_env(**values):
        for key, value in values.items():
            monkeypatch.setenv(key, value)
        get_settings.cache_clear()

    rate_limit._hits.clear()
    return set_env


@pytest.fixture
def account(run_db):
    """Creates an account and returns (user, password)."""

    def create(email):
        password = secrets.token_urlsafe(12)
        return run_db(lambda session: create_user(session, email, password)), password

    return create


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def login(client, email, password):
    return client.post("/auth/login", json={"email": email, "password": password})


def status_of(client, method, url, headers=None):
    return client.request(method, url, headers=headers or {}).status_code


def ids(client, url, headers):
    response = client.get(url, headers=headers)
    assert response.status_code == 200
    return sorted(str(row["id"]) for row in response.json())


@pytest.mark.parametrize("kind", ["none", "malformed", "forged", "expired", "outsider"])
@pytest.mark.parametrize(("method", "url"), CALLS)
def test_without_a_staff_token_401(db_client, env, account, kind, method, url):
    user, _ = account(OUTSIDER if kind == "outsider" else DELEGATE)
    if kind == "expired":
        env(ACCESS_TOKEN_EXPIRE_MINUTES="-1")
    token = create_access_token(user)
    if kind == "forged":
        good = get_settings().jwt_secret_key
        env(JWT_SECRET_KEY="f" * 32)
        signing_input = token.rsplit(".", 1)[0]
        token = f"{signing_input}.{_sign(signing_input)}"
        env(JWT_SECRET_KEY=good)
    headers = {"none": None, "malformed": bearer("not-a-token")}.get(kind, bearer(token))
    assert status_of(db_client, method, url, headers) == 401


def test_health_stays_open(db_client):
    assert db_client.get("/health").status_code == 200


def test_delegate_reads_only_their_own(db_client, sign_in):
    headers = sign_in(DELEGATE)
    assert ids(db_client, "/agents", headers) == ["1"]
    assert ids(db_client, "/alerts", headers) == ["1", "2", "3", "4"]
    assert ids(db_client, "/alerts?agent_id=1", headers) == ["1", "2", "3", "4"]
    assert ids(db_client, "/notifications?agent_id=1", headers) == ["1"]
    for url in ("/alerts?agent_id=2", "/notifications?agent_id=2", "/regional-dashboard"):
        assert status_of(db_client, "GET", url, headers) == 403, url


@pytest.mark.parametrize("url", ["/notifications/2/read", "/notifications/read-all"])
def test_delegate_marks_only_their_own(db_client, sign_in, url):
    delegate, manager = sign_in(DELEGATE), sign_in(MANAGER)

    def read_at():
        return db_client.get("/notifications?agent_id=2", headers=manager).json()[0]["read_at"]

    assert status_of(db_client, "PATCH", f"{url}?agent_id=2", delegate) == 403
    assert read_at() is None


def test_delegate_cannot_reach_another_notice_by_its_id(db_client, sign_in):
    delegate, manager = sign_in(DELEGATE), sign_in(MANAGER)
    url = "/notifications/2/read?agent_id=1"  # own agent_id, a notice of delegate 2
    assert status_of(db_client, "PATCH", url, delegate) == 404
    (notice,) = db_client.get("/notifications?agent_id=2", headers=manager).json()
    assert (notice["id"], notice["read_at"]) == (2, None)


@pytest.mark.parametrize("url", PATCHES)
def test_manager_marks_nothing(db_client, sign_in, url):
    manager = sign_in(MANAGER)
    assert status_of(db_client, "PATCH", url, manager) == 403
    assert db_client.get("/notifications?agent_id=1", headers=manager).json()[0]["read_at"] is None


def test_manager_reads_everything(db_client, sign_in):
    headers = sign_in(MANAGER)
    assert ids(db_client, "/agents", headers) == ["1", "2"]
    assert ids(db_client, "/alerts", headers) == ["1", "2", "3", "4", "5", "6"]
    assert ids(db_client, "/alerts?agent_id=2", headers) == ["5", "6"]
    assert ids(db_client, "/notifications?agent_id=1", headers) == ["1"]
    assert ids(db_client, "/notifications?agent_id=2", headers) == ["2"]
    assert status_of(db_client, "GET", "/regional-dashboard", headers) == 200


@pytest.mark.parametrize(
    ("email", "role", "agent_id", "name"),
    [
        (DELEGATE, "sales_delegate", 1, "Agent One"),
        (MANAGER, "regional_manager", None, "Manager One"),
    ],
)
def test_login_and_me_say_who_you_are(db_client, account, email, role, agent_id, name):
    user, password = account(email)
    response = login(db_client, f"  {email.upper()} ", password)
    assert response.status_code == 200
    body = response.json()
    expected = {"id": user.id, "email": email, "role": role, "agent_id": agent_id, "name": name}
    assert body["token_type"] == "bearer"
    assert {key: body["user"][key] for key in expected} == expected

    me = db_client.get("/auth/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json() == body["user"]


def test_every_refused_login_looks_the_same(db_client, account):
    _, password = account(DELEGATE)
    _, outsider_password = account(OUTSIDER)
    refused = [
        login(db_client, DELEGATE, password + "x"),
        login(db_client, "nobody@example.test", password),
        login(db_client, OUTSIDER, outsider_password),
    ]
    assert {response.status_code for response in refused} == {401}
    assert len({response.text for response in refused}) == 1
    assert len({response.headers["www-authenticate"] for response in refused}) == 1


def test_outsider_has_no_me(db_client, sign_in):
    assert status_of(db_client, "GET", "/auth/me", sign_in(OUTSIDER)) == 401


@pytest.mark.parametrize("address", ["%@example.test", "o%@example.test", "on_@example.test"])
def test_address_match_is_exact(db_client, account, address):
    user, password = account(address)
    assert status_of(db_client, "GET", "/agents", bearer(create_access_token(user))) == 401
    assert login(db_client, address, password).status_code == 401


def test_staff_row_in_another_case_still_matches(db_client, run_db, account):
    async def capitals(session):
        await session.execute(
            update(SalesAgent).where(SalesAgent.id == 1).values(email="One@Example.TEST")
        )
        await session.commit()

    run_db(capitals)
    _, password = account(DELEGATE)
    response = login(db_client, DELEGATE, password)
    assert response.status_code == 200
    assert response.json()["user"]["agent_id"] == 1


def test_address_in_both_tables_is_refused_and_logged_without_it(
    db_client, run_db, account, caplog
):
    async def also_manager(session):
        await session.execute(update(RegionalManager).values(email=DELEGATE))
        await session.commit()

    run_db(also_manager)
    user, password = account(DELEGATE)
    assert login(db_client, DELEGATE, password).status_code == 401
    assert status_of(db_client, "GET", "/agents", bearer(create_access_token(user))) == 401
    assert "more than one staff row" in caplog.text
    assert "example.test" not in caplog.text


@pytest.mark.parametrize("email", [DELEGATE, MANAGER, "ONE@EXAMPLE.TEST"])
def test_registration_never_takes_a_staff_address(db_client, env, run_db, email):
    body = {"email": email, "password": secrets.token_urlsafe(12)}
    env(REGISTRATION_ENABLED="false")
    closed = db_client.post("/auth/register", json=body)
    env(REGISTRATION_ENABLED="true")
    staff = db_client.post("/auth/register", json=body)
    assert staff.status_code == 403
    assert staff.json() == closed.json()
    assert run_db(lambda session: get_user_by_email(session, email)) is None


@pytest.mark.parametrize("secret", ["", "change-me-in-development", "s" * 31])
def test_weak_secret_closes_sign_in(db_client, env, account, caplog, secret):
    user, password = account(DELEGATE)
    env(JWT_SECRET_KEY=secret)
    headers = bearer(create_access_token(user))  # signed with the secret in use
    for url in [*GETS, "/auth/me"]:
        assert status_of(db_client, "GET", url, headers) == 401, url
    caplog.clear()
    assert login(db_client, DELEGATE, password).status_code == 503
    (record,) = [item for item in caplog.records if item.name == "app.api.auth"]
    assert "JWT_SECRET_KEY" in record.getMessage()
    if secret:
        assert secret not in record.getMessage()


def test_outsider_cannot_spend_provider_money(run_db, env, account):
    env(EXTERNAL_PROVIDERS_ENABLED="true")

    def allowed(email):
        user, _ = account(email)

        class Credentials:
            scheme = "Bearer"
            credentials = create_access_token(user)

        return run_db(lambda session: providers_allowed(Credentials, session))

    assert allowed(DELEGATE) is True
    assert allowed(OUTSIDER) is False


def test_token_ends_when_the_password_changes(db_client, run_db, account):
    user, password = account(DELEGATE)
    old = bearer(login(db_client, DELEGATE, password).json()["access_token"])
    assert status_of(db_client, "GET", "/agents", old) == 200

    async def replace(session):
        await session.execute(
            update(User)
            .where(User.id == user.id)
            .values(hashed_password=hash_password(secrets.token_urlsafe(12)))
        )
        await session.commit()

    run_db(replace)
    assert status_of(db_client, "GET", "/agents", old) == 401


def test_token_does_not_pass_to_the_next_account_with_its_id(db_client, run_db, account):
    user, _ = account(DELEGATE)
    old = bearer(create_access_token(user))

    async def remove(session):
        await session.execute(delete(User).where(User.id == user.id))
        await session.commit()

    run_db(remove)
    successor, _ = account("two@example.test")
    assert successor.id == user.id  # SQLite hands the newest id out again
    assert status_of(db_client, "GET", "/agents", old) == 401


def test_token_without_the_password_claim_is_refused(db_client, account):
    user, _ = account(DELEGATE)
    expires = datetime.now(UTC) + timedelta(minutes=5)
    signing_input = ".".join(
        (
            _json_b64encode({"alg": "HS256", "typ": "JWT"}),
            _json_b64encode({"sub": str(user.id), "email": user.email, "exp": int(expires.timestamp())}),
        )
    )
    token = f"{signing_input}.{_sign(signing_input)}"
    assert status_of(db_client, "GET", "/agents", bearer(token)) == 401


def test_register_answers_without_staff_fields(db_client, env):
    env(REGISTRATION_ENABLED="true")
    body = {"email": OUTSIDER, "password": secrets.token_urlsafe(12)}
    response = db_client.post("/auth/register", json=body)
    assert response.status_code == 201
    assert set(response.json()["user"]) == {"id", "email", "created_at"}
