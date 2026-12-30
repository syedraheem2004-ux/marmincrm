"""Run separately for approved local deliveries and periodic customer signals."""

import logging
import sys
import time

from app.database.connection import SessionLocal
from app.models import Account
from app.models import operations_v1 as t
from app.routers.team import escalate
from app.services.operations import deliver
from app.services.signals import evaluate
from sqlalchemy import select, union


def tick(refresh=True, strict=False):
    with SessionLocal() as db:
        escalate(db)
        db.commit()
        count = deliver(db)
        db.commit()
        if not refresh:
            return count
        ids = list(
            db.scalars(
                union(
                    *(
                        select(tab.c.account_id)
                        for tab in (
                            t.rights,
                            t.enrolments,
                            t.production,
                            t.profiles,
                            t.signals,
                        )
                    )
                )
            )
        )
        for key in ids:
            try:
                customer = db.get(Account, key, with_for_update=True)
                if customer and customer.status != "inactive":
                    evaluate(db, key)
                db.commit()
            except Exception:
                db.rollback()
                logging.error("Signal refresh failed for account %s", key)
                if strict or "--once" in sys.argv:
                    raise
        return count


if __name__ == "__main__":
    counter = 0
    while True:
        tick(counter % 10 == 0)
        if "--once" in sys.argv:
            break
        counter += 1
        time.sleep(30)
