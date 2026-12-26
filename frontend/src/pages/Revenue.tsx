import { useState } from "react";
import Action from "../components/Action";
import { api, dateTime, useData } from "../services/workspace";
import type { Panel } from "../types/hub";

function Readiness({ data }: Panel) {
  const entries = Object.entries(data.checks).filter(([, v]) => v !== null);
  const finished = entries.filter(([, v]) => v).length;
  return (
    <article>
      <h2>
        Readiness · {finished}/{entries.length}
      </h2>
      <progress value={finished} max={entries.length} />
      {entries.map(([label, yes]) => (
        <p key={label}>
          <span className={"hub-state " + (yes ? "hub-ok" : "hub-risk")}>
            {yes ? "Ready" : "Pending"}
          </span>
          {label}
        </p>
      ))}
      <small>
        Integration and acceptance come from the existing onboarding workflow. Provider activation
        is a separate simulation.
      </small>
    </article>
  );
}
function Production(panel: Panel) {
  const { root, edit, data, refresh, role } = panel;
  const p = data.production;
  return (
    <>
      <h2>Production accounts · Simulator</h2>
      <p>
        {p?.provider_ref || "No simulated account number"} · {p?.state || "Not ready"} ·{" "}
        {p?.connection || "Not tested"}
      </p>
      <Readiness {...panel} />
      {edit &&
        data.next
          .filter(
            (s) =>
              !["Approved", "Not ready", "Closed", "Restricted", "Suspended"].includes(s) ||
              ["Account Manager", "Super Admin"].includes(role),
          )
          .map((s) => (
            <details key={s}>
              <summary>Record {s}</summary>
              <Action
                label={"Confirm " + s}
                refresh={refresh}
                submit={(d) => api.post(root + "/activation", { ...d, target: s })}
              >
                <label>
                  Approval or evidence reference
                  <input name="evidence" required minLength={2} />
                </label>
                <small>Activation requests require another authorized reviewer.</small>
              </Action>
            </details>
          ))}
      <article>
        <h2>Invoice monitoring</h2>
        <p>
          Activated {dateTime(p?.activated_at)} · First acceptance {dateTime(p?.first_invoice_at)} ·
          Last check {dateTime(p?.verified_at)}
        </p>
        <div className="numbers">
          {Object.entries(data.totals).map(([key, value]) => (
            <article key={key}>
              <small>{key}</small>
              <strong>{value}</strong>
            </article>
          ))}
        </div>
        {p?.state === "Live" && edit && (
          <Action
            label="Import simulated batch"
            refresh={refresh}
            submit={(d) => api.post(root + "/metrics", d)}
          >
            <label>
              Unique batch reference
              <input name="reference" required />
            </label>
            <div className="hub-row">
              {["accepted", "failed", "pending"].map((k) => (
                <label key={k}>
                  {k}
                  <input type="number" name={k} defaultValue={0} min={0} required />
                </label>
              ))}
            </div>
            <label>
              Connectivity
              <select name="connectivity">
                <option>Healthy</option>
                <option>Failed</option>
              </select>
            </label>
          </Action>
        )}
        {data.batches.map((b) => (
          <p key={b.id}>
            {b.reference} · {dateTime(b.created_at)} · {b.accepted} accepted / {b.failed} failed /{" "}
            {b.pending} pending · {b.connectivity}
          </p>
        ))}
      </article>
    </>
  );
}
function Billing({ data, refresh, root, role, edit }: Panel) {
  const s = data.subscription;
  return (
    <>
      <h2>Plans and billing</h2>
      <p>
        {s
          ? s.plan + " · " + s.currency + " " + s.amount + " · Renewal " + s.renewal
          : "No subscription"}{" "}
        · {data.entitlement?.state || "No entitlement"}
      </p>
      {["Super Admin", "Sales Manager"].includes(role) && (
        <details>
          <summary>Create plan</summary>
          <Action label="Save plan" refresh={refresh} submit={(d) => api.post("/ops/plans", d)}>
            <label>
              Plan name
              <input name="name" required />
            </label>
            <label>
              Billing
              <select name="billing">
                <option>Prepaid</option>
                <option>Postpaid</option>
              </select>
            </label>
            <div className="hub-row">
              <label>
                Invoices per term
                <input type="number" name="allowance" min={1} required />
              </label>
              <label>
                Warning %<input type="number" name="warning" defaultValue={75} required />
              </label>
              <label>
                Critical %<input type="number" name="critical" defaultValue={90} required />
              </label>
            </div>
          </Action>
        </details>
      )}
      {edit && data.plans.length > 0 && (
        <details>
          <summary>Set entitlement or renew</summary>
          <Action
            label="Save contract"
            refresh={refresh}
            reset={false}
            submit={(d) => api.post(root + "/contract", d)}
          >
            <label>
              Plan
              <select name="plan_id" defaultValue={data.entitlement?.plan_id}>
                {data.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.billing} · {p.allowance} invoices
                  </option>
                ))}
              </select>
            </label>
            <div className="hub-row">
              <label>
                Term begins
                <input
                  name="period_start"
                  type="date"
                  required
                  defaultValue={data.entitlement?.period_start}
                />
              </label>
              <label>
                Renewal date
                <input name="renewal" type="date" defaultValue={s?.renewal} required />
              </label>
            </div>
            <div className="hub-row">
              <label>
                Amount
                <input
                  type="number"
                  step=".01"
                  min={0}
                  name="amount"
                  defaultValue={s?.amount}
                  required
                />
              </label>
              <label>
                Currency
                <select name="currency" defaultValue={s?.currency}>
                  {["AED", "USD", "SAR", "INR", "GBP", "EUR"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select name="state" defaultValue={data.entitlement?.state}>
                  <option>Active</option>
                  <option>Paused</option>
                  <option>Cancelled</option>
                </select>
              </label>
            </div>
          </Action>
        </details>
      )}
      {edit && data.entitlement && (
        <details>
          <summary>Record subscription invoice</summary>
          <Action
            label="Record bill"
            refresh={refresh}
            submit={(d) => api.post(root + "/bills", d)}
          >
            <label>
              Reference
              <input name="reference" required />
            </label>
            <label>
              Invoice amount ({s?.currency})
              <input type="number" step=".01" min=".01" name="amount" required />
            </label>
            <label>
              Due date
              <input type="date" name="due" required />
            </label>
          </Action>
        </details>
      )}
      {data.bills.map((b) => (
        <article key={b.id}>
          <h2>
            {b.reference} · {b.currency} {b.amount}
          </h2>
          <p>
            Due {b.due} · Outstanding {b.balance}
          </p>
          {data.payments
            .filter((p) => p.bill_id === b.id)
            .map((p) => (
              <p key={p.id}>
                {p.method} · {p.reference} · {p.amount}
              </p>
            ))}
          {edit && Number(b.balance) > 0 && (
            <Action
              label="Record simulated payment"
              refresh={refresh}
              submit={(d) => api.post(root + "/bills/" + b.id + "/payments", d)}
            >
              <label>
                Receipt reference
                <input name="reference" required />
              </label>
              <label>
                Amount
                <input name="amount" type="number" step=".01" min=".01" max={b.balance} required />
              </label>
              <label>
                Method
                <select name="method">
                  <option>Bank confirmation</option>
                  <option>Simulated card</option>
                </select>
              </label>
            </Action>
          )}
        </article>
      ))}
    </>
  );
}
function Signals({ data, root, refresh, role, edit }: Panel) {
  const [brief, setBrief] = useState("");
  const options = useData<{ ai_enabled: boolean }>("/alerts");
  return (
    <>
      <h2>Subscription signals</h2>
      <div className="numbers">
        <article>
          <small>Health / 100</small>
          <strong>{data.score ?? "—"}</strong>
        </article>
        <article>
          <small>Data coverage</small>
          <strong>{data.coverage}%</strong>
        </article>
        <article>
          <small>Term usage</small>
          <strong>{data.usage == null ? "—" : data.usage + "%"}</strong>
        </article>
      </div>
      <details>
        <summary>Score breakdown and history</summary>
        {Object.entries(data.factors).map(([k, v]) => (
          <p key={k}>
            {k} · {v ? v.join(" / ") : "No data"}
          </p>
        ))}
        {data.scores.map((s) => (
          <p key={s.id}>
            {dateTime(s.created_at)} · {s.score}
          </p>
        ))}
      </details>
      <Action
        label="Prepare customer review"
        submit={async (d) => {
          const r = await api.post(root + "/insights", { external: d.external === "on" });
          setBrief(r.data.source + "\n" + r.data.text);
        }}
      >
        {options.data?.ai_enabled && (
          <label>
            <input type="checkbox" name="external" />
            Send readiness and aggregate metrics to OpenAI for this review
          </label>
        )}
      </Action>
      {brief && <p className="hub-note">{brief}</p>}
      {edit && (
        <Action
          label="Recalculate signals"
          refresh={refresh}
          submit={() => api.post(root + "/evaluate")}
        />
      )}
      {data.signals.map((s) => (
        <article key={s.id}>
          <span className={"hub-state " + (s.state === "Resolved" ? "hub-ok" : "hub-risk")}>
            {s.severity} · {s.state}
          </span>
          <small>{dateTime(s.created_at)}</small>
          <h2>{s.code}</h2>
          <p>{s.reason}</p>
          {s.ticket_id && <p>Support ticket #{s.ticket_id}</p>}
          {s.deal_id && <p>Sales opportunity #{s.deal_id}</p>}
          {edit && s.state !== "Resolved" && (
            <Action
              label="Record action"
              refresh={refresh}
              submit={(d) => api.post(root + "/signals/" + s.id, d)}
            >
              <label>
                Action
                <select name="action">
                  <option>Acknowledge</option>
                  <option>Resolve</option>
                  {!s.ticket_id && <option value="Ticket">Create support ticket</option>}
                  {!s.deal_id &&
                    ["Renewal", "Expansion"].includes(s.code) &&
                    ["Super Admin", "Sales Manager"].includes(role) && (
                      <option value="Opportunity">Create pipeline opportunity</option>
                    )}
                </select>
              </label>
              <label>
                Action notes
                <input name="note" required minLength={2} />
              </label>
            </Action>
          )}
        </article>
      ))}
    </>
  );
}
export default function Revenue({ area, ...panel }: Panel & { area: string }) {
  const { data } = panel;
  if (area === "production") return <Production {...panel} />;
  if (area === "billing") return <Billing {...panel} />;
  if (area === "signals") return <Signals {...panel} />;
  return (
    <>
      <h2>Operations reports</h2>
      <p>
        {data.trained} certified of {data.learners} enrolments · Feedback {data.feedback ?? "—"} / 5
      </p>
      {data.rollup && (
        <>
          <Readiness {...panel} />
          <article>
            <h2>Customer portfolio</h2>
            <div className="report-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Company",
                      "Simulation",
                      "Renewal",
                      "Open signals",
                      "Certificates",
                      "Health",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rollup.map((r) => (
                    <tr key={r.id}>
                      <td>{r.company_name}</td>
                      <td>{r.production || "—"}</td>
                      <td>{r.renewal || "—"}</td>
                      <td>{r.alerts}</td>
                      <td>{r.certificates}</td>
                      <td>{r.health ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </>
      )}
    </>
  );
}
