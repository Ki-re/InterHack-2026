"""Opens the account of a staff member, or gives it a new password.

Run in back/ (in the container: `docker compose exec backend ...`, without -T):

    python -m scripts.create_account EMAIL

The password is asked for twice on the terminal.
"""

import argparse
import asyncio
import getpass
import sys
import warnings

from pydantic import ValidationError

from app.db import AsyncSessionLocal
from app.models.user import User
from app.schemas.auth import AuthCredentials
from app.services.auth import (
    create_user,
    find_staff,
    get_user_by_email,
    hash_password,
    normalize_email,
)


async def create_account(email: str) -> str:
    """Returns what was done; raises SystemExit with the reason when nothing was."""
    email = normalize_email(email)
    async with AsyncSessionLocal() as session:
        if await find_staff(session, User(email=email)) is None:
            raise SystemExit("Refused: this is not the address of a delegate or a manager.")
        user = await get_user_by_email(session, email)
        if user is not None:
            if input("The account exists. Replace its password? [y/N] ").strip().lower() != "y":
                raise SystemExit("Nothing changed.")

        # getpass warns before it falls back to a prompt that shows what is typed.
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            try:
                password = getpass.getpass("Password: ")
                again = getpass.getpass("Password again: ")
            except getpass.GetPassWarning:
                raise SystemExit("The password cannot be hidden here. Nothing changed.") from None
        if again != password:
            raise SystemExit("The passwords differ. Nothing changed.")
        try:
            AuthCredentials(email=email, password=password)
        except ValidationError:
            # The error itself would repeat the password.
            raise SystemExit("The password needs 8 to 128 characters. Nothing changed.") from None

        if user is None:
            await create_user(session, email, password)
            return "Account created."
        user.hashed_password = hash_password(password)
        await session.commit()
        return "Password replaced."


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m scripts.create_account")
    parser.add_argument("email")
    args = parser.parse_args(argv)
    # Without a terminal the password would be echoed as it is typed.
    if not sys.stdin.isatty():
        raise SystemExit("This command needs a terminal (with docker compose exec, leave out -T).")
    print(asyncio.run(create_account(args.email)))


if __name__ == "__main__":
    main()
