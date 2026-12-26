"""Frozen relational definitions shared by the operations migration and Alembic metadata.
For subsequent schema versions add migrations rather than changing this snapshot.
"""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from app.models.lifecycle import label, metadata, pk, relation, stamp

tables = []


def table(name, *columns, account=True):
    links = [relation("account_id", "accounts")] if account else []
    t = sa.Table(name, metadata, pk(), *links, *columns, stamp("created_at"))
    if account:
        sa.Index("ix_" + name + "_account", t.c.account_id)
    tables.append(t)
    return t


def col(name, kind, default=None):
    return sa.Column(name, kind, nullable=default is None, server_default=default)


def dt(name):
    return col(name, sa.DateTime(timezone=True))


def count(name, initial="0"):
    return col(name, sa.Integer, initial)


def data(name):
    return col(name, JSONB, "{}")


def unique(*args):
    return sa.UniqueConstraint(*args)


profiles = table(
    "tax_profiles",
    label("tin_suffix", 4),
    col("trn_suffix", sa.String(4)),
    label("emirate"),
    label("licence_reference"),
    label("registered_email"),
    label("status"),
    col("profile_ref", sa.Text),
    label("consent_ref"),
    relation("recorded_by", "users"),
    unique("account_id"),
)
journal = table(
    "operation_history",
    label("area"),
    label("action"),
    label("detail"),
    relation("actor", "users", True),
)
mailboxes = table(
    "shared_mailboxes",
    label("address"),
    label("display_name"),
    label("signature"),
    data("roles"),
    col("enabled", sa.Boolean, "true"),
    unique("address"),
    account=False,
)
templates = table(
    "message_templates",
    relation("mailbox_id", "shared_mailboxes"),
    label("name"),
    label("subject"),
    label("body"),
    unique("mailbox_id", "name"),
    account=False,
)
messages = table(
    "customer_mail",
    relation("mailbox_id", "shared_mailboxes"),
    relation("actor", "users", True),
    label("peer"),
    label("subject"),
    label("body"),
    label("state"),
    label("thread_key"),
    dt("scheduled_at"),
    dt("delivered_at"),
    col("dedupe", sa.Text),
    unique("dedupe"),
    sa.Index("mail_due", "state", "scheduled_at"),
)
programs = table(
    "learning_programs",
    label("name"),
    data("topics"),
    data("questions"),
    count("pass_mark", "80"),
    count("attempt_limit", "3"),
    count("minutes", "15"),
    label("material"),
    unique("name"),
    account=False,
)
sessions = table(
    "learning_sessions",
    relation("program_id", "learning_programs"),
    relation("trainer_id", "users"),
    label("mode"),
    label("language"),
    label("zone"),
    label("location"),
    count("duration", "60"),
    sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
    label("state"),
    data("completed_topics"),
)
enrolments = table(
    "enrolments",
    relation("session_id", "learning_sessions"),
    relation("contact_id", "contacts"),
    label("attendance"),
    col("access_digest", sa.String(64)),
    dt("expires"),
    dt("started"),
    col("certificate", sa.Text),
    dt("passed_at"),
    col("rating", sa.Integer),
    col("feedback", sa.Text),
    unique("session_id", "contact_id"),
    unique("certificate"),
    unique("access_digest"),
)
attempts = table(
    "learning_attempts",
    relation("enrolment_id", "enrolments"),
    count("score"),
    data("answers"),
)
files = table(
    "operation_files",
    relation("session_id", "learning_sessions", True),
    relation("message_id", "customer_mail", True),
    label("filename"),
    sa.Column("content", sa.LargeBinary, nullable=False),
    sa.CheckConstraint("num_nonnulls(session_id,message_id)=1"),
)
production = table(
    "production_accounts",
    label("state"),
    col("provider_ref", sa.Text),
    col("connection", sa.Text),
    dt("activated_at"),
    dt("verified_at"),
    dt("first_invoice_at"),
    relation("requested_by", "users", True),
    relation("approved_by", "users", True),
    unique("account_id"),
)
metrics = table(
    "invoice_batches",
    label("reference"),
    count("accepted"),
    count("failed"),
    count("pending"),
    label("connectivity"),
    unique("account_id", "reference"),
)
plans = table(
    "service_plans",
    label("name"),
    count("allowance"),
    label("billing"),
    count("warning", "75"),
    count("critical", "90"),
    unique("name"),
    account=False,
)
rights = table(
    "entitlements",
    relation("plan_id", "service_plans"),
    label("state"),
    sa.Column("period_start", sa.Date, nullable=False),
    unique("account_id"),
)
bills = table(
    "subscription_bills",
    label("reference"),
    label("currency"),
    sa.Column("amount", sa.Numeric(15, 2), nullable=False),
    sa.Column("due", sa.Date, nullable=False),
    unique("account_id", "reference"),
)
payments = table(
    "subscription_payments",
    relation("bill_id", "subscription_bills"),
    label("reference"),
    label("method"),
    sa.Column("amount", sa.Numeric(15, 2), nullable=False),
    unique("account_id", "reference"),
)
signals = table(
    "subscription_signals",
    label("code"),
    label("reason"),
    label("severity"),
    label("state"),
    relation("owner_id", "users", True),
    relation("deal_id", "opportunities", True),
    relation("ticket_id", "work_items", True),
    dt("cleared_at"),
    sa.Index(
        "ux_open_signal",
        "account_id",
        "code",
        unique=True,
        postgresql_where=sa.text("cleared_at IS NULL"),
    ),
)
scores = table("health_scores", count("score"), data("factors"))
