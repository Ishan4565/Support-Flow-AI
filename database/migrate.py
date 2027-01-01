"""Safe, additive SQLite migration for SupportFlow AI. Runs at every start; a no-op when current."""
import logging
import sqlite3
from datetime import datetime

from sqlalchemy import inspect, text

from backend.app import config  # noqa: F401  (loads .env before the database path is read)
from database import models  # noqa: F401  (registers all models)
from database.session import DB_PATH, Base, engine
from ml.language import detect

log = logging.getLogger(__name__)


# Columns added after the first release: table -> column -> SQL type.
ADDED_COLUMNS = {
    "tickets": {"customer_id": "INTEGER REFERENCES users(id) ON DELETE SET NULL"},
    "messages": {"language": "VARCHAR(10)", "script": "VARCHAR(12)"},
    "suggested_responses": {"language": "VARCHAR(10)", "script": "VARCHAR(12)", "image_count": "INTEGER"},
}


def _missing_columns() -> list[tuple[str, str, str]]:
    inspector = inspect(engine)
    missing = []
    for table, columns in ADDED_COLUMNS.items():
        if inspector.has_table(table):
            present = {column["name"] for column in inspector.get_columns(table)}
            missing += [(table, name, kind) for name, kind in columns.items() if name not in present]
    return missing


def _backup():
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    target = DB_PATH.with_name(f"{DB_PATH.stem}.pre-migration-{stamp}.db")
    source, copy = sqlite3.connect(DB_PATH), sqlite3.connect(target)
    try:
        source.backup(copy)  # Includes changes still in the write-ahead log.
    finally:
        copy.close()
        source.close()
    return target


def _detect_languages(connection) -> None:
    """Fill the new language columns for messages stored before they existed."""
    rows = connection.execute(text("SELECT id, body FROM messages WHERE sender_role = 'customer'")).all()
    for message_id, body in rows:
        if writing := detect(body):
            connection.execute(
                text("UPDATE messages SET language = :language, script = :script WHERE id = :id"),
                {"language": writing.language, "script": writing.script, "id": message_id},
            )


def migrate() -> None:
    """Create missing tables and columns. Existing values are never changed or removed."""
    missing = _missing_columns()
    if missing:
        log.info("Backed up the database to %s", _backup())

    Base.metadata.create_all(engine)

    if missing:
        with engine.begin() as connection:
            for table, name, kind in missing:
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {kind}"))
                log.info("Added %s.%s", table, name)
            connection.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_tickets_customer_id ON tickets (customer_id)"
            ))
            if ("messages", "language") in {(table, name) for table, name, _ in missing}:
                _detect_languages(connection)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    migrate()
    print("Database is up to date.")
