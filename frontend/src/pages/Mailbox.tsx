import { useState } from "react";
import Action from "../components/Action";
import { Files } from "../components/HubFiles";
import { api, dateTime } from "../services/workspace";
import type { Panel, View } from "../types/hub";

export function Tax({ root, data, refresh, edit }: Panel) {
  const p = data.profile;
  const index = p ? data.steps.indexOf(p.status) : -1;
  const next = data.steps[index + 1];
  return (
    <>
      <h2>EmaraTax onboarding</h2>
      <p>
        UAE accounts only. The taxpayer must use the{" "}
        <a href="https://eservices.tax.gov.ae/" rel="noreferrer" target="_blank">
          official EmaraTax portal
        </a>
        . This tracker simulates provider responses. Never enter credentials, full tax numbers or
        one-time codes.
      </p>
      <article>
        <div className="hub-inline">
          {data.steps.map((s, i) => (
            <span className={"hub-state " + (index >= i ? "hub-ok" : "")} key={s}>
              {i + 1}. {s}
            </span>
          ))}
        </div>
        {p && (
          <>
            <p>
              {p.emirate} · TIN ending {p.tin_suffix} · VAT {p.trn_suffix || "Not supplied"}
              <br />
              {p.registered_email} · {p.profile_ref || "Waiting for link"}
            </p>
            <small>
              Consent {p.consent_ref} · Licence {p.licence_reference}
            </small>
          </>
        )}
        {edit && !p && (
          <Action
            label="Register tax profile"
            refresh={refresh}
            submit={(d) => api.post(root + "/tax", { ...d, trn_suffix: d.trn_suffix || null })}
          >
            <div className="hub-row">
              <label>
                TIN last four
                <input
                  name="tin_suffix"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  required
                />
              </label>
              <label>
                VAT TRN last four (optional)
                <input name="trn_suffix" pattern="[0-9]{4}" maxLength={4} />
              </label>
              <label>
                Emirate
                <input required name="emirate" />
              </label>
              <label>
                Licence reference
                <input required name="licence_reference" />
              </label>
            </div>
            <label>
              Generic customer email
              <input required type="email" name="registered_email" />
            </label>
            <label>
              Consent record reference
              <input name="consent_ref" required minLength={2} />
            </label>
          </Action>
        )}
        {edit && p && next && (
          <Action
            label={"Simulate " + next}
            refresh={refresh}
            submit={(d) => api.post(root + "/tax/verify", { ...d, target: next })}
          >
            <label>
              Evidence reference for {next}
              <input name="evidence" required minLength={2} />
            </label>
          </Action>
        )}
      </article>
    </>
  );
}

type Mail = View["messages"][number];
function Compose({ panel, parent }: { panel: Panel; parent?: Mail }) {
  const { data, root, refresh } = panel;
  const [box, setBox] = useState(parent?.mailbox_id ?? data.boxes.find((b) => b.enabled)?.id);
  const [template, setTemplate] = useState("");
  const [incoming, setIncoming] = useState(false);
  const t = data.templates.find((t) => t.id === Number(template) && t.mailbox_id === box);
  const [result, setResult] = useState("");
  if (!box) return <p>No active shared mailbox is assigned to this role.</p>;
  return (
    <Action
      label={incoming ? "Import local reply" : "Save draft"}
      refresh={refresh}
      reset={false}
      submit={async (d) => {
        await api.post(root + "/mail", {
          mailbox_id: box,
          subject: d.subject,
          peer: d.peer,
          body: d.body,
          reply_to: parent?.id,
          inbound: incoming,
          reference: d.reference || null,
        });
        setResult(incoming ? "Imported into inbox." : "Saved for approval.");
      }}
    >
      {!parent && (
        <label>
          Shared mailbox
          <select
            value={box}
            onChange={(e) => {
              setBox(Number(e.target.value));
              setTemplate("");
            }}
          >
            {data.boxes
              .filter((b) => b.enabled)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.address}
                </option>
              ))}
          </select>
        </label>
      )}
      <label>
        <input type="checkbox" checked={incoming} onChange={(e) => setIncoming(e.target.checked)} />
        Simulate incoming email from a registered contact
      </label>
      {incoming ? (
        <label>
          Unique source message ID
          <input name="reference" required />
        </label>
      ) : (
        <label>
          Template
          <select value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">Blank message</option>
            {data.templates
              .filter((t) => t.mailbox_id === box)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <label>
        {incoming ? "From" : "To"}
        <input name="peer" type="email" required defaultValue={parent?.peer} readOnly={!!parent} />
      </label>
      <div key={String(t?.id) + incoming}>
        <label>
          Subject
          <input
            name="subject"
            required
            defaultValue={t?.subject ?? (parent ? "Re: " + parent.subject : "")}
          />
        </label>
        <label>
          Message
          <textarea name="body" required defaultValue={t?.body} />
        </label>
      </div>
      {!incoming && <p>{data.boxes.find((b) => b.id === box)?.signature}</p>}
      {result && <p role="status">{result}</p>}
    </Action>
  );
}
export function Mailbox(panel: Panel & { roles: string[] }) {
  const { data, refresh, root, role, roles } = panel;
  const [filter, setFilter] = useState("");
  const [thread, setThread] = useState("");
  const [editing, setEditing] = useState(0);
  const box = data.boxes.find((b) => b.id === editing);
  const messages = data.messages.filter(
    (m) => (!filter || m.state === filter) && (!thread || m.thread_key === thread),
  );
  return (
    <>
      <h2>Shared email</h2>
      <p>Local inbox and outbox. Each message requires approval before simulated delivery.</p>
      <details>
        <summary>Compose or import email</summary>
        <Compose panel={panel} />
      </details>
      {["Super Admin", "Sales Manager", "Training Manager", "Account Manager"].includes(role) && (
        <details>
          <summary>Templates and signatures</summary>
          <Action
            label="Save template"
            refresh={refresh}
            submit={(d) => api.post("/ops/templates", { ...d, mailbox_id: Number(d.mailbox_id) })}
          >
            <label>
              Mailbox
              <select name="mailbox_id">
                {data.boxes
                  .filter((b) => b.enabled)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.address}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Template name
              <input name="name" required />
            </label>
            <label>
              Subject
              <input name="subject" required />
            </label>
            <label>
              Body · Use {"{{company}}"} for the customer name
              <textarea name="body" required />
            </label>
          </Action>
          {data.templates.map((t) => (
            <p key={t.id}>
              {t.name} · {t.subject}
            </p>
          ))}
        </details>
      )}
      {role === "Super Admin" && (
        <details>
          <summary>Manage mailboxes</summary>
          <label>
            Configuration
            <select value={editing} onChange={(e) => setEditing(Number(e.target.value))}>
              <option value={0}>New mailbox</option>
              {data.boxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.address}
                </option>
              ))}
            </select>
          </label>
          <Action
            key={editing}
            label="Save mailbox"
            reset={false}
            refresh={refresh}
            submit={(d, form) =>
              api.post("/ops/mailboxes", {
                ...d,
                roles: new FormData(form).getAll("roles"),
                enabled: d.enabled === "on",
              })
            }
          >
            <label>
              Address
              <input
                name="address"
                type="email"
                required
                readOnly={!!box}
                defaultValue={box?.address}
              />
            </label>
            <label>
              Display name
              <input name="display_name" required defaultValue={box?.display_name} />
            </label>
            <label>
              Signature
              <textarea name="signature" defaultValue={box?.signature} />
            </label>
            {roles
              .filter((r) => r !== "Super Admin" && r !== "Management")
              .map((r) => (
                <label key={r}>
                  <input
                    type="checkbox"
                    name="roles"
                    value={r}
                    defaultChecked={box?.roles.includes(r)}
                  />
                  {r}
                </label>
              ))}
            <label>
              <input type="checkbox" name="enabled" defaultChecked={box?.enabled ?? true} />
              Enabled
            </label>
          </Action>
        </details>
      )}
      <label>
        Folder
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All mail</option>
          {["Draft", "Scheduled", "Local sent", "Inbox", "Cancelled"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {thread && <button onClick={() => setThread("")}>Show every thread</button>}
      {!messages.length && <p>No messages here.</p>}
      {messages.map((m) => (
        <article key={m.id}>
          <span className="hub-state">{m.state}</span>
          <small>
            #{m.id} · {dateTime(m.delivered_at || m.scheduled_at || m.created_at)}
          </small>
          <h2>{m.subject}</h2>
          <small>
            {data.boxes.find((b) => b.id === m.mailbox_id)?.address} · {m.peer}
          </small>
          <p>{m.body}</p>
          <Files panel={panel} kind="mail" id={m.id} upload={m.state === "Draft"} />
          {m.state === "Draft" && (
            <Action
              label="Approve local delivery"
              refresh={refresh}
              submit={(d) =>
                api.post(root + "/mail/" + m.id, {
                  action: "approve",
                  scheduled_at: d.when ? new Date(d.when).toISOString() : null,
                })
              }
            >
              <label>
                Optional delivery time · blank keeps original schedule
                <input type="datetime-local" name="when" />
              </label>
            </Action>
          )}
          <div className="hub-inline">
            <button
              onClick={() => {
                setThread(m.thread_key);
                setFilter("");
              }}
            >
              View thread
            </button>
            {["Draft", "Scheduled"].includes(m.state) && (
              <Action
                label="Cancel message"
                refresh={refresh}
                submit={() => api.post(root + "/mail/" + m.id, { action: "cancel" })}
              />
            )}
          </div>
          {["Inbox", "Local sent"].includes(m.state) && (
            <details>
              <summary>Reply</summary>
              <Compose panel={panel} parent={m} />
            </details>
          )}
        </article>
      ))}
    </>
  );
}
