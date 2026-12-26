import { useState } from "react";
import Sidebar from "../components/Sidebar";
import Action from "../components/Action";
import { api, dateTime, useData } from "../services/workspace";
import { useAuth } from "../context/useAuth";

interface Customer {
  id: number;
  company_name: string;
  country: string;
  status: string;
  plan?: string;
  industry?: string;
  erp_system?: string;
  website?: string;
  owner_id?: number;
  renewal?: string;
  amount?: string;
  currency?: string;
  health?: string;
}
interface Portfolio {
  accounts: Customer[];
  managers: { id: number; full_name: string; name: string }[];
  leads: { id: number; company_name: string; score: number }[];
  wins: {
    source_account?: number;
    id: number;
    company_name: string;
    title: string;
    country: string;
  }[];
}
interface Timeline {
  deals: { id: number; title: string; stage: string; currency: string; estimated_value: string }[];
  work: { id: number; kind: string; title: string; status: string; progress?: string }[];
  contacts: { id: number; name: string; email: string; phone: string; position: string }[];
  events: {
    id: number;
    kind: string;
    note: string;
    full_name: string;
    scheduled_at: string;
    happened_at: string;
    done: boolean;
  }[];
}
function Relationship({
  subject,
  account,
  managers,
  refresh,
}: {
  managers: Portfolio["managers"];
  subject: string;
  account?: Customer;
  refresh: () => void;
}) {
  const { user } = useAuth();
  const { data, error, refresh: reload } = useData<Timeline>("/history/" + subject);
  const [brief, setBrief] = useState("");
  const { data: options } = useData<{ ai_enabled: boolean }>("/alerts");
  const writable = user?.role !== "Management";
  const path = "/portfolio/" + account?.id;
  const update = () => {
    reload();
    refresh();
    setBrief("");
  };
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {account && (
        <>
          <article>
            <small>
              {account.country} · {account.status}
            </small>
            <h2>{account.company_name}</h2>
            <p>
              {[account.industry, account.erp_system, account.website].filter(Boolean).join(" / ")}
            </p>
            {managers.length > 0 && (
              <details>
                <summary>Manage account owner</summary>
                <Action
                  label="Assign owner"
                  reset={false}
                  refresh={update}
                  submit={(d) =>
                    api.patch("/accounts/" + account.id, { owner_id: Number(d.owner) })
                  }
                >
                  <label>
                    Employee
                    <select name="owner" required defaultValue={account.owner_id || ""}>
                      <option disabled value="">
                        Select an owner
                      </option>
                      {managers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name} / {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </Action>
              </details>
            )}
            <details>
              <summary>Sales and service history</summary>
              {data?.deals.map((o) => (
                <p key={o.id}>
                  {o.title} / {o.stage} / {o.currency} {o.estimated_value}
                </p>
              ))}
              {data?.work.map((w) => (
                <p key={w.id}>
                  {w.kind} #{w.id} / {w.title} / {w.status} / {w.progress}
                </p>
              ))}
            </details>
            <p>
              {account.plan
                ? [
                    account.plan,
                    account.currency + " " + account.amount,
                    "Renewal " + account.renewal,
                    account.health,
                  ].join(" · ")
                : "No subscription recorded"}
            </p>
            {writable && user?.role !== "Sales Executive" && (
              <details>
                <summary>Manage renewal and health</summary>
                <Action
                  label="Save subscription"
                  submit={(d) => api.put(path + "/subscription", d)}
                  refresh={update}
                  reset={false}
                >
                  <label>
                    Plan
                    <input name="plan" required defaultValue={account.plan ?? ""} />
                  </label>
                  <label>
                    Renewal date
                    <input
                      type="date"
                      required
                      name="renewal"
                      defaultValue={account.renewal ?? ""}
                    />
                  </label>
                  <label>
                    Contract value
                    <input
                      required
                      type="number"
                      name="amount"
                      min="0"
                      step=".01"
                      defaultValue={account.amount ?? ""}
                    />
                  </label>
                  <label>
                    Currency
                    <select name="currency" defaultValue={account.currency ?? "USD"}>
                      {["USD", "AED", "SAR", "INR", "GBP", "EUR"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Health
                    <select name="health" defaultValue={account.health ?? "Healthy"}>
                      {["Healthy", "Watch", "At risk"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                </Action>
              </details>
            )}
          </article>
          <article>
            <h2>Customer brief</h2>
            <Action
              label="Prepare brief"
              submit={async (d) => {
                const result = await api.post("/brief/" + account.id, {
                  external: d.external === "yes",
                });
                setBrief(result.data.source + "\n" + result.data.text);
              }}
            >
              {options?.ai_enabled && (
                <label>
                  <input type="checkbox" name="external" value="yes" /> Send activity dates, ticket
                  status and priority and subscription status to OpenAI for this brief
                </label>
              )}
            </Action>
            {brief && <p role="status">{brief}</p>}
          </article>
          <article>
            <h2>Contacts</h2>
            {data?.contacts.map((c) => (
              <p key={c.id}>{[c.name, c.position, c.email, c.phone].filter(Boolean).join(" · ")}</p>
            ))}
            {writable && (
              <details>
                <summary>Add contact</summary>
                <Action
                  label="Save contact"
                  refresh={update}
                  submit={(d) => api.post(path + "/contacts", { ...d, email: d.email || null })}
                >
                  <label>
                    Contact name
                    <input name="name" required />
                  </label>
                  <label>
                    Position
                    <input name="position" />
                  </label>
                  <label>
                    Email
                    <input type="email" name="email" />
                  </label>
                  <label>
                    Phone
                    <input name="phone" />
                  </label>
                </Action>
              </details>
            )}
          </article>
        </>
      )}
      <article>
        <h2>Interaction history</h2>
        {writable && (
          <Action
            label="Record activity"
            refresh={update}
            submit={(d) =>
              api.post("/history/" + subject, {
                ...d,
                scheduled_at: d.scheduled_at ? new Date(d.scheduled_at).toISOString() : null,
              })
            }
          >
            <label>
              Activity
              <select name="kind">
                {["Note", "Call", "Email", "Meeting", "Follow-up"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Notes
              <textarea name="note" required maxLength={3000} />
            </label>
            <label>
              Schedule a reminder (optional)
              <input name="scheduled_at" type="datetime-local" />
            </label>
          </Action>
        )}
        {data?.events.map((e) => (
          <section key={e.id}>
            <small>
              {dateTime(e.happened_at)} · {e.full_name} · {e.kind}
            </small>
            <p>{e.note}</p>
            {!e.done && (
              <>
                <strong>Due {dateTime(e.scheduled_at)}</strong>
                {writable && (
                  <Action
                    label="Mark complete"
                    refresh={update}
                    submit={() => api.post("/activities/" + e.id + "/complete")}
                  />
                )}
              </>
            )}
          </section>
        ))}
      </article>
    </>
  );
}

export default function Success() {
  const { data, error, refresh } = useData<Portfolio>("/portfolio");
  const [selected, setSelected] = useState("");
  const subject = selected || (data?.accounts.length ? "account/" + data.accounts[0].id : "");
  return (
    <div className="crm-layout">
      <Sidebar />
      <main className="crm-main operations">
        <h1>Customer Success</h1>
        <p>Review wins, manage renewals and plan follow-ups.</p>
        {error && <p role="alert">{error}</p>}
        {data?.wins.map((w) => (
          <article key={w.id}>
            <small>WON · AWAITING CONVERSION</small>
            <h2>
              {w.title} · {w.company_name} ({w.country})
            </h2>
            <Action
              label="Convert lead"
              refresh={refresh}
              submit={async (d) => {
                const r = await api.post("/opportunities/" + w.id + "/convert", {
                  account_id: Number(d.account) || null,
                });
                setSelected("account/" + r.data.account_id);
              }}
            >
              <label>
                Destination
                <select name="account" required defaultValue={w.source_account ?? ""}>
                  <option value="" disabled>
                    Choose an account or create one
                  </option>
                  {!w.source_account && <option value="0">Create new prospect</option>}
                  {data.accounts
                    .filter((a) => !w.source_account || a.id === w.source_account)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company_name} · {a.country} #{a.id}
                      </option>
                    ))}
                </select>
              </label>
            </Action>
          </article>
        ))}
        <label>
          Customer or lead
          <select value={subject} onChange={(e) => setSelected(e.target.value)}>
            <option value="" disabled>
              Select a record
            </option>
            {data?.accounts.map((a) => (
              <option key={a.id} value={"account/" + a.id}>
                {a.company_name} · #{a.id} {a.health}
              </option>
            ))}
            {data?.leads.map((l) => (
              <option key={"lead" + l.id} value={"lead/" + l.id}>
                Lead · {l.company_name} · score {l.score}/100
              </option>
            ))}
          </select>
        </label>
        {subject && (
          <Relationship
            managers={data?.managers ?? []}
            key={subject}
            subject={subject}
            refresh={refresh}
            account={data?.accounts.find((a) => "account/" + a.id === subject)}
          />
        )}
      </main>
    </div>
  );
}
