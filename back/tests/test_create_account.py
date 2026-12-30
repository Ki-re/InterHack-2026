"""The command that opens staff accounts."""

import asyncio
import os
import secrets
import subprocess
import sys
import warnings
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.services import auth
from app.services.auth import get_user_by_email, verify_password
from scripts import create_account

STAFF = "one@example.test"


@pytest.fixture
def run(db_client, tmp_path, monkeypatch):
    """Runs the command on the temporary database with the given answers."""
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}", poolclass=NullPool
    )
    monkeypatch.setattr(create_account, "AsyncSessionLocal", async_sessionmaker(engine))
    monkeypatch.setattr(sys, "stdin", SimpleNamespace(isatty=lambda: True))

    def command(email, *passwords, replace="y"):
        answers = iter(passwords)
        monkeypatch.setattr(create_account.getpass, "getpass", lambda prompt: next(answers))
        monkeypatch.setattr("builtins.input", lambda prompt: replace)
        create_account.main([email])

    yield command
    asyncio.run(engine.dispose())


def stored(run_db, email=STAFF):
    return run_db(lambda session: get_user_by_email(session, email))


def test_new_account(run, run_db, db_client, capsys):
    password = secrets.token_urlsafe(12)
    run(" One@Example.TEST", password, password)
    assert verify_password(password, stored(run_db).hashed_password)
    output = capsys.readouterr()
    assert "Account created." in output.out
    assert password not in output.out + output.err
    response = db_client.post("/auth/login", json={"email": STAFF, "password": password})
    assert response.status_code == 200


def test_not_staff_is_refused(run, run_db):
    with pytest.raises(SystemExit, match="Refused"):
        run("new@example.test")  # no password is asked for
    assert stored(run_db, "new@example.test") is None


@pytest.mark.parametrize("length", [7, 129])
def test_length_rules_of_the_api(run, run_db, length, capsys):
    password = "p" * length
    with pytest.raises(SystemExit, match="8 to 128") as refused:
        run(STAFF, password, password)
    assert password not in str(refused.value)
    assert stored(run_db) is None


def test_the_two_passwords_must_agree(run, run_db):
    with pytest.raises(SystemExit, match="differ"):
        run(STAFF, secrets.token_urlsafe(12), secrets.token_urlsafe(12))
    assert stored(run_db) is None


def test_replace_only_after_asking(run, run_db):
    first, second = secrets.token_urlsafe(12), secrets.token_urlsafe(12)
    run(STAFF, first, first)
    with pytest.raises(SystemExit, match="Nothing changed"):
        run(STAFF, second, second, replace="")
    assert verify_password(first, stored(run_db).hashed_password)

    run(STAFF, second, second)
    assert verify_password(second, stored(run_db).hashed_password)


def test_a_hash_with_another_count_waits_for_the_script(run, run_db, db_client, monkeypatch):
    password = secrets.token_urlsafe(12)
    with monkeypatch.context() as patch:
        patch.setattr(auth, "PASSWORD_ITERATIONS", 260_000)
        run_db(lambda session: auth.create_user(session, STAFF, password))
    assert "$260000$" in stored(run_db).hashed_password

    def sign_in(with_password):
        return db_client.post("/auth/login", json={"email": STAFF, "password": with_password})

    refused, wrong = sign_in(password), sign_in(password + "x")
    assert refused.status_code == 401
    assert (refused.status_code, refused.text) == (wrong.status_code, wrong.text)

    run(STAFF, password, password)
    assert sign_in(password).status_code == 200


def test_no_password_is_read_where_it_would_show(run, run_db, monkeypatch):
    first, second = secrets.token_urlsafe(12), secrets.token_urlsafe(12)
    run(STAFF, first, first)
    before = stored(run_db).hashed_password

    def shows_what_is_typed(prompt):
        warnings.warn("echo", create_account.getpass.GetPassWarning, stacklevel=2)
        return second

    monkeypatch.setattr(create_account.getpass, "getpass", shows_what_is_typed)
    with pytest.raises(SystemExit, match="cannot be hidden"):
        create_account.main([STAFF])
    assert stored(run_db).hashed_password == before


def test_needs_a_terminal(tmp_path):
    done = subprocess.run(
        [sys.executable, "-m", "scripts.create_account", STAFF],
        cwd=Path(__file__).parent.parent,
        env={**os.environ, "DATABASE_URL": f"sqlite+aiosqlite:///{(tmp_path / 'x.db').as_posix()}"},
        input="",
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 1
    assert "needs a terminal" in done.stderr
    assert "Traceback" not in done.stderr
