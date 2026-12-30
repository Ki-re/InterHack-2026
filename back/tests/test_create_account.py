"""The command that opens staff accounts."""

import asyncio
import os
import secrets
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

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
