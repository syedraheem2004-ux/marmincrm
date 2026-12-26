import { useState } from "react";
import Sidebar from "../components/Sidebar";
import Action from "../components/Action";
import { api, dateTime, useData } from "../services/workspace";
import { useAuth } from "../context/useAuth";

type Row = Record<string, string | number>;
interface Overview {
  metrics: Row;
  revenue?: Row[];
  staff?: Row[];
  sources?: Row[];
}
interface Employees {
  people: { id: number; full_name: string; email: string; role_id: number; is_active: boolean }[];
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
function Report({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <details>
      <summary>{title}</summary>
      {rows.length ? (
        <div className="report-scroll">
          <table>
            <thead>
              <tr>
                {Object.keys(rows[0]).map((k) => (
                  <th key={k}>{k.replaceAll("_", " ")}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {Object.entries(row).map(([k, v]) => (
                    <td key={k}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No records yet.</p>
      )}
    </details>
  );
}
export function Insights() {
  const { data, error } = useData<Overview>("/overview", 60000);
  const { data: alerts, error: alertError } = useData<{
    notices: { category: string; summary: string; due: string }[];
  }>("/alerts", 60000);
  return (
    <section className="metrics">
      <h2>Business overview</h2>
      {(error || alertError) && <p role="alert">{error || alertError}</p>}
      <div className="numbers">
        {Object.entries(data?.metrics ?? {}).map(([key, value]) => (
          <article key={key}>
            <small>{key.replaceAll("_", " ")}</small>
            <strong>
              {value}
              {key === "conversion" ? "%" : ""}
            </strong>
          </article>
        ))}
      </div>
      <details open={!!alerts?.notices.length}>
        <summary>Action queue · {alerts?.notices.length ?? 0}</summary>
        {alerts?.notices.map((a, i) => (
          <p key={i}>
            <b>{a.category}</b> · {a.summary} · {dateTime(a.due)}
          </p>
        ))}
        {!alerts?.notices.length && <p>Nothing due right now.</p>}
      </details>
      {data?.revenue && <Report title="Monthly revenue by currency" rows={data.revenue} />}
      {data?.staff && <Report title="Employee activity and SLA performance" rows={data.staff} />}
      {data?.sources && <Report title="Acquisition by source" rows={data.sources} />}
    </section>
  );
}

export function Administration() {
  const { user } = useAuth();
  const { data, error, refresh } = useData<Employees>("/employees");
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
          <p>Process approved local messages that are due and refresh customer signals.</p>
          <Action
            label="Run automation now"
            refresh={refresh}
            submit={async () => {
              setNotice("");
              const result = await api.post("/automation/run");
              setNotice("Signals refreshed. Local deliveries completed: " + result.data.delivered);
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
              await api.post("/employees", { ...d, role_id: Number(d.role_id), is_active: true });
              setNotice("Employee created.");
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
              Initial password
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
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
                {e.operation} · {e.resource} #{e.record_id} · {e.fields.join(", ")}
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
                  <select name="active" defaultValue={e.is_active ? "yes" : "no"}>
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
