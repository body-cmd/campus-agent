"""Manage school-specific moderator grants on the application host."""
import argparse

from dotenv import load_dotenv

from .accounts import _database
from .campus import SCHOOLS


def main():
    load_dotenv()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["grant", "revoke"])
    parser.add_argument("school", choices=sorted(SCHOOLS) + ["*"], help="a school id, or * for the mutual-aid queue of every school")
    parser.add_argument("username")
    args = parser.parse_args()
    with _database() as db:
        account = db.execute("SELECT id FROM accounts WHERE username=?", (args.username,)).fetchone()
        if account is None:
            parser.error("Register the account first and verify the username.")
        sql = ("INSERT OR IGNORE INTO campus_moderators(school,account_id) VALUES(?,?)"
               if args.action == "grant" else "DELETE FROM campus_moderators WHERE school=? AND account_id=?")
        changed = db.execute(sql, (args.school, account["id"])).rowcount
    print(args.action, args.school, args.username, "updated" if changed else "unchanged")


if __name__ == "__main__":
    main()
