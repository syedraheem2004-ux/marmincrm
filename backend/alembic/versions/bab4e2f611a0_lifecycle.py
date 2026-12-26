"""Customer lifecycle and transactional change history (PostgreSQL)."""

from alembic import op

revision = "bab4e2f611a0"
down_revision = "ab124de301ac"

tables = (
    "users",
    "accounts",
    "leads",
    "opportunities",
    "work_items",
    "contacts",
    "interactions",
    "subscriptions",
    "work_events",
    "documents",
)


def upgrade():
    op.execute("""
        ALTER TABLE users ADD COLUMN session_version integer NOT NULL DEFAULT 0;
        CREATE FUNCTION crm_session_version() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (OLD.role_id,OLD.is_active,OLD.password_hash) IS DISTINCT FROM
             (NEW.role_id,NEW.is_active,NEW.password_hash) THEN
            NEW.session_version := OLD.session_version + 1;
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER invalidate_sessions BEFORE UPDATE ON users
          FOR EACH ROW EXECUTE FUNCTION crm_session_version();
        ALTER TABLE work_items
          ADD COLUMN assignee integer REFERENCES users(id),
          ADD COLUMN priority varchar(10) NOT NULL DEFAULT 'normal',
          ADD COLUMN category varchar(100) NOT NULL DEFAULT 'General',
          ADD COLUMN deadline timestamptz,
          ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
          ADD COLUMN completed_at timestamptz,
          ADD COLUMN escalated boolean NOT NULL DEFAULT false;
        UPDATE work_items SET created_at=updated_at,
          completed_at=CASE WHEN status IN ('Resolved','Live') THEN updated_at END,
          deadline=CASE WHEN kind='support' THEN updated_at + interval '24 hours' END;
        CREATE TABLE contacts (
          id serial PRIMARY KEY, account_id integer NOT NULL REFERENCES accounts(id),
          name varchar(150) NOT NULL, email varchar(255), phone varchar(50), position varchar(100),
          UNIQUE(account_id,email));
        CREATE TABLE interactions (
          id serial PRIMARY KEY, account_id integer REFERENCES accounts(id),
          lead_id integer REFERENCES leads(id), author integer NOT NULL REFERENCES users(id),
          kind varchar(30) NOT NULL, note text NOT NULL, scheduled_at timestamptz,
          happened_at timestamptz NOT NULL DEFAULT now(), done boolean NOT NULL DEFAULT false,
          CHECK(num_nonnulls(account_id,lead_id)=1));
        CREATE TABLE subscriptions (
          id serial PRIMARY KEY, account_id integer NOT NULL UNIQUE REFERENCES accounts(id),
          plan varchar(120) NOT NULL, renewal date NOT NULL, health varchar(20) NOT NULL,
          amount numeric(15,2) NOT NULL CHECK(amount>=0), currency varchar(3) NOT NULL,
          updated_at timestamptz NOT NULL DEFAULT now());
        CREATE TABLE work_events (
          id serial PRIMARY KEY, item_id integer NOT NULL REFERENCES work_items(id),
          actor integer NOT NULL REFERENCES users(id), kind varchar(32) NOT NULL,
          label varchar(200) NOT NULL, result varchar(80) NOT NULL, note text NOT NULL,
          responsible integer REFERENCES users(id), due_at timestamptz, expected text,
          occurred_at timestamptz NOT NULL DEFAULT now());
        CREATE TABLE documents (
          id serial PRIMARY KEY, event_id integer NOT NULL UNIQUE REFERENCES work_events(id),
          filename varchar(180) NOT NULL, content bytea NOT NULL);
        CREATE TABLE audit_log (
          id bigserial PRIMARY KEY, actor integer, resource text NOT NULL, record_id integer NOT NULL,
          operation text NOT NULL, fields text[] NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now());
        CREATE INDEX audit_recent ON audit_log(recorded_at DESC);
        CREATE INDEX work_event_item ON work_events(item_id,id);
        CREATE INDEX interaction_account ON interactions(account_id);
        CREATE INDEX interaction_lead ON interactions(lead_id);
        CREATE INDEX work_by_account ON work_items(account_id);
        CREATE FUNCTION crm_audit() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE changed text[];
        BEGIN
          SELECT ARRAY(SELECT key FROM jsonb_each(to_jsonb(NEW) - 'content') pair
                       WHERE pair.value IS DISTINCT FROM (to_jsonb(OLD)->pair.key)) INTO changed;
          INSERT INTO audit_log(actor,resource,record_id,operation,fields)
          VALUES(NULLIF(current_setting('crm.actor',true),'')::integer,TG_TABLE_NAME,NEW.id,TG_OP,changed);
          RETURN NEW;
        END $$;
    """)
    for table in tables:
        op.execute(
            f"CREATE TRIGGER record_change AFTER INSERT OR UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION crm_audit()"
        )


def downgrade():
    for table in tables:
        op.execute(f"DROP TRIGGER record_change ON {table}")
    op.execute("""
        DROP TRIGGER invalidate_sessions ON users;
        DROP FUNCTION crm_session_version();
        ALTER TABLE users DROP COLUMN session_version;
        DROP FUNCTION crm_audit();
        DROP INDEX work_by_account;
        DROP TABLE documents, work_events, subscriptions, interactions, contacts, audit_log;
        ALTER TABLE work_items DROP COLUMN assignee, DROP COLUMN priority, DROP COLUMN category,
          DROP COLUMN deadline, DROP COLUMN created_at, DROP COLUMN completed_at, DROP COLUMN escalated;
    """)
