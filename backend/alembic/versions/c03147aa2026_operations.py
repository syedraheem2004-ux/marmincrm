"""Internal CRM operations, local provider simulations and training."""

from alembic import op
from app.models.operations_v1 import mailboxes, tables

revision = "c03147aa2026"
down_revision = "bab4e2f611a0"


def upgrade():
    for table in tables:
        table.create(op.get_bind())
        op.execute(
            f"CREATE TRIGGER record_change AFTER INSERT OR UPDATE ON {table.name} FOR EACH ROW EXECUTE FUNCTION crm_audit()"
        )
    op.execute("""INSERT INTO roles(name,description) VALUES
        ('Training Manager','Manage learning programmes and sessions'),
        ('Platform Trainer','Deliver assigned training')
        ON CONFLICT(name) DO NOTHING""")
    for name, roles in {
        "onboarding": ["Account Manager", "Implementation Engineer"],
        "emaratax": ["Implementation Engineer", "Account Manager"],
        "training": [
            "Training Manager",
            "Platform Trainer",
            "Implementation Engineer",
            "Account Manager",
        ],
        "support": ["Support Engineer"],
        "sales": ["Sales Manager", "Sales Executive"],
        "accounts": ["Account Manager", "Sales Manager"],
        "integration": ["Implementation Engineer"],
    }.items():
        op.get_bind().execute(
            mailboxes.insert().values(
                address=name + "@marmin.example",
                display_name=name.title(),
                signature="Marmin Connect · " + name.title(),
                roles=roles,
            )
        )


def downgrade():
    for table in reversed(tables):
        table.drop(op.get_bind())
    # Retain roles because employees can be assigned to them.
