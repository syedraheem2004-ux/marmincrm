import { Link } from "react-router-dom";
import { useState } from "react";
import Sidebar from "../components/Sidebar";
import Action from "../components/Action";
import { api, dateTime, useData } from "../services/workspace";
import { useAuth } from "../context/useAuth";

interface Employees {
  mail_ready: boolean;
  assignments: { id: number; kind: string; assignee: number }[];
  people: {
    id: number;
    full_name: string;
    email: string;
    role_id: number;
    is_active: boolean;
  }[];
  roles: { id: number; name: string }[];
  audit: {
    id: number;
    operation: string;
    resource: string;
    record_id: number;
    recorded_at: string;
    actor: string;
    fields: string[];
  }[];
}
export function Administration() {
  const { user } = useAuth();
  const { data, error, refresh } = useData<Employees>("/employees");
  const [preferInvite, setInvite] = useState(true);
  const invite = preferInvite && data?.mail_ready;
  const [notice, setNotice] = useState("");
  const roles = data?.roles.map((r) => (
    <option key={r.id} value={r.id}>
      {r.name}
    </option>
  ));
  return (
    <div className="crm-layout">
      <Sidebar />
      <main className="crm-main operations">
        <h1>Administration</h1>
        <article>
          <h2>Scheduled work</h2>
          <p>Escalate overdue cases and process approved local messages.</p>
          <Action
            label="Run automation now"
            refresh={refresh}
            submit={async () => {
              setNotice("");
              const result = await api.post("/automation/run");
              setNotice("Local deliveries completed: " + result.data.delivered);
            }}
          />
        </article>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <details>
          <summary>Provision employee</summary>
          <Action
            label="Create employee"
            refresh={refresh}
            submit={async (d) => {
              await api.post("/employees", {
                ...d,
                role_id: Number(d.role_id),
                is_active: true,
              });
              setNotice(
                invite
                  ? "Invitation sent. The link expires in 30 minutes."
                  : "Employee created. Password change required at first login.",
              );
            }}
          >
            <label>
              Full name
              <input name="full_name" required minLength={2} />
            </label>
            <label>
              Employee email
              <input type="email" name="email" required />
            </label>
            <label>
              Login setup
              <select
                value={invite ? "invite" : "manual"}
                onChange={(e) => setInvite(e.target.value === "invite")}
              >
                <option value="invite" disabled={!data?.mail_ready}>
                  {data?.mail_ready
                    ? "Email invitation"
                    : "Email invitation · configure SMTP first"}
                </option>
                <option value="manual">Initial password</option>
              </select>
            </label>
            {!invite && (
              <label>
                Initial password
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  required
                />
              </label>
            )}
            <label>
              Role
              <select name="role_id" required defaultValue="">
                <option value="" disabled>
                  Choose role
                </option>
                {roles}
              </select>
            </label>
          </Action>
        </details>
        <details>
          <summary>Change history · Latest 200 records</summary>
          {data?.audit.map((e) => (
            <section key={e.id}>
              <small>
                {dateTime(e.recorded_at)} · {e.actor || "System"}
              </small>
              <p>
                {e.operation} · {e.resource} #{e.record_id} ·{" "}
                {e.fields.join(", ")}
              </p>
            </section>
          ))}
        </details>
        {data?.people.map((e) => (
          <article key={e.id}>
            <h2>
              {e.full_name} · {e.is_active ? "Active" : "Disabled"}
            </h2>
            <small>{e.email}</small>
            {data.assignments.some((w) => w.assignee === e.id) && (
              <section>
                <p>
                  Review open assignments before changing this employee’s role
                  or access.
                </p>
                {data.assignments
                  .filter((w) => w.assignee === e.id)
                  .map((w) => {
                    const required =
                      w.kind === "onboarding"
                        ? "Implementation Engineer"
                        : "Support Engineer";
                    const valid =
                      e.is_active &&
                      data.roles.some(
                        (r) => r.id === e.role_id && r.name === required,
                      );
                    return (
                      <p key={w.id}>
                        <Link to={"/" + w.kind + "?item=" + w.id}>
                          {w.kind === "onboarding" ? "Onboarding" : "Case"} #
                          {w.id}
                        </Link>
                        {!valid && " · Reassign to an active " + required}
                      </p>
                    );
                  })}
              </section>
            )}
            {user?.id !== e.id && (
              <Action
                label="Save access"
                refresh={refresh}
                reset={false}
                submit={async (d) => {
                  await api.patch("/employees/" + e.id, {
                    role_id: Number(d.role),
                    is_active: d.active === "yes",
                  });
                  setNotice("Access updated for " + e.full_name);
                }}
              >
                <label>
                  Role
                  <select name="role" defaultValue={e.role_id}>
                    {roles}
                  </select>
                </label>
                <label>
                  Access
                  <select
                    name="active"
                    defaultValue={e.is_active ? "yes" : "no"}
                  >
                    <option value="yes">Active</option>
                    <option value="no">Disabled</option>
                  </select>
                </label>
              </Action>
            )}
          </article>
        ))}
      </main>
    </div>
  );
}
