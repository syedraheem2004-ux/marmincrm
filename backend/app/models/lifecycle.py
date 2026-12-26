"""SQLAlchemy metadata for the lifecycle tables queried with parameterized SQL."""

import sqlalchemy as sa

from app.database.base import Base

metadata = Base.metadata


def pk():
    return sa.Column("id", sa.Integer, primary_key=True)


def relation(name, parent, optional=False, unique=False):
    return sa.Column(
        name,
        sa.Integer,
        sa.ForeignKey(parent + ".id"),
        nullable=optional,
        unique=unique,
    )


def label(name, size=None):
    return sa.Column(name, sa.String(size) if size else sa.Text, nullable=False)


def stamp(name):
    return sa.Column(
        name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


contacts = sa.Table(
    "contacts",
    metadata,
    pk(),
    relation("account_id", "accounts"),
    label("name", 150),
    sa.Column("email", sa.String(255)),
    sa.Column("phone", sa.String(50)),
    sa.Column("position", sa.String(100)),
    sa.UniqueConstraint("account_id", "email"),
)

interactions = sa.Table(
    "interactions",
    metadata,
    pk(),
    relation("account_id", "accounts", True),
    relation("lead_id", "leads", True),
    relation("author", "users"),
    label("kind", 30),
    label("note"),
    sa.Column("scheduled_at", sa.DateTime(timezone=True)),
    stamp("happened_at"),
    sa.Column("done", sa.Boolean, nullable=False, server_default=sa.false()),
    sa.CheckConstraint("num_nonnulls(account_id,lead_id)=1"),
    sa.Index("interaction_account", "account_id"),
    sa.Index("interaction_lead", "lead_id"),
)

subscriptions = sa.Table(
    "subscriptions",
    metadata,
    pk(),
    relation("account_id", "accounts", unique=True),
    label("plan", 120),
    sa.Column("renewal", sa.Date, nullable=False),
    label("health", 20),
    sa.Column("amount", sa.Numeric(15, 2), nullable=False),
    label("currency", 3),
    stamp("updated_at"),
    sa.CheckConstraint("amount>=0"),
)

events = sa.Table(
    "work_events",
    metadata,
    pk(),
    relation("item_id", "work_items"),
    relation("actor", "users"),
    label("kind", 32),
    label("label", 200),
    label("result", 80),
    label("note"),
    relation("responsible", "users", optional=True),
    sa.Column("due_at", sa.DateTime(timezone=True)),
    sa.Column("expected", sa.Text),
    stamp("occurred_at"),
    sa.Index("work_event_item", "item_id", "id"),
)

documents = sa.Table(
    "documents",
    metadata,
    pk(),
    relation("event_id", "work_events", unique=True),
    label("filename", 180),
    sa.Column("content", sa.LargeBinary, nullable=False),
)

audit = sa.Table(
    "audit_log",
    metadata,
    sa.Column("id", sa.BigInteger, primary_key=True),
    sa.Column("actor", sa.Integer),
    label("resource"),
    sa.Column("record_id", sa.Integer, nullable=False),
    label("operation"),
    sa.Column("fields", sa.ARRAY(sa.Text), nullable=False),
    stamp("recorded_at"),
)
sa.Index("audit_recent", audit.c.recorded_at.desc())
