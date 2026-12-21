"""Initialize only the single local store, without demonstration transactions."""
import argparse
from sqlalchemy.orm import Session

from app.db import engine
from app.models.operations import Audit, Store
from app.scope import scope, scoped


def initialize(db):
    if db.scalar(scoped(Store)):
        return
    db.add(Store(**scope(), name="HLSBRASIL", site="MLB", currency="BRL"))
    db.add(Audit(**scope(), actor="owner", action="local.initialize",
                 subject="HLSBRASIL", changes={"site": "MLB", "currency": "BRL"}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--approve", required=True, action="store_true")
    parser.parse_args()
    with Session(engine) as session, session.begin():
        initialize(session)
