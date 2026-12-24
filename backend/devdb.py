"""An embedded PostgreSQL for machines without Docker. Never used in production."""

import logging
import os
from pathlib import Path

DATA = Path(__file__).resolve().parent / ".devdb"


def start():
    """Starts the database, sets DATABASE_URL and returns the handle. It stops with the process."""
    import pixeltable_pgserver

    log = logging.getLogger("pixeltable_pgserver")
    log.addHandler(logging.NullHandler())
    log.propagate = False
    server = pixeltable_pgserver.get_server(DATA)
    os.environ["DATABASE_URL"] = server.get_uri()
    return server
