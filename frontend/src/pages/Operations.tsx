import { useState } from "react";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/useAuth";
import { useLocation } from "react-router-dom";
import "./Operations.css";

import { api, useData, dateTime } from "../services/workspace";
import Action from "../components/Action";

type Kind = "onboarding" | "support";
interface Item {
  project_code?: string;
  account_id: number;
  account_status: string;
  id: number;
  company_name: string;
  title: string;
  details: string;
  status: string;
  assignee?: number;
  priority: string;
  category: string;
  escalated: boolean;
  deadline: string;
  overdue: boolean;
  engineer?: string;
  created_at: string;
  completed_at?: string;
}
interface Queue {
  steps: string[];
  items: Item[];
  engineers: { id: number; full_name: string }[];
  checks: Record<string, Record<string, string[]>>;
  approvals: string[];
}
interface Log {
  events: {
    id: number;
    kind: string;
    label: string;
    result: string;
    note: string;
    full_name: string;
    occurred_at: string;
    expected?: string;
    responsible?: number;
    due_at?: string;
    document_id?: number;
    filename?: string;
  }[];
  pending: string[];
}

function Engineers({
  queue,
  required = false,
  saved,
}: {
  queue: Queue;
  required?: boolean;
  saved?: number;
}) {
  return (
    <label>
      Engineer
      <select name="assignee" required={required} defaultValue={saved || ""}>
        <option value="">{required ? "Choose engineer" : "Unassigned"}</option>
        {!required && <option value="auto">Automatic · least active work</option>}
        {queue.engineers.map((e) => (
          <option key={e.id} value={e.id}>
            {e.full_name} #{e.id}
          </option>
        ))}
      </select>
    </label>
  );
}

function WorkDetail({
  url,
  item,
  queue,
  edit,
  reload,
}: {
  url: string;
  item: Item;
  queue: Queue;
  edit: boolean;
  reload: () => void;
}) {
  const { user } = useAuth();
  const { data, error, refresh } = useData<Log>(url);
  const checks = queue.checks[item.status] ?? {};
  const [custom, setCustom] = useState("");
  const update = () => {
    refresh();
    reload();
  };
  const done = ["Live", "Resolved", "Closed"].includes(item.status);
  const review = ["Super Admin", "Account Manager"].includes(user?.role ?? "");
  const post = (fields: Record<string, unknown>) =>
    api.post(url + "/events", fields);
  const approval = data?.pending[0];
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {!edit &&
        !done &&
        user?.role === "Implementation Engineer" &&
        data?.events
          .filter(
            (event, index, all) =>
              event.responsible === user.id &&
              checks[event.kind] &&
              !all
                .slice(index + 1)
                .some((e) => e.label === event.label && e.kind === event.kind),
          )
          .map((event) => (
            <Action
              key={event.id}
              label="Update assigned task"
              refresh={update}
              submit={(fields) =>
                post({ ...fields, kind: event.kind, label: event.label })
              }
            >
              <h3>
                {event.kind} / {event.label}
              </h3>
              <label>
                Outcome
                <select name="result">
                  {(event.kind === "Test"
                    ? ["Pass", "Fail"]
                    : ["Started", "Blocked", "Done"]
                  ).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              {event.kind === "Test" && (
                <label>
                  Expected result
                  <input
                    required
                    name="expected"
                    defaultValue={event.expected}
                  />
                </label>
              )}
              <label>
                Actual result or notes
                <textarea required name="note" />
              </label>
            </Action>
          ))}
      {edit && !done && (
        <>
          <Action
            key={item.assignee + ":" + queue.engineers.map(e=>e.id).join(",")}
            reset={false}
            label="Assign engineer"
            refresh={update}
            submit={(d) =>
              post({ kind: "Assignment", assignee: Number(d.assignee) })
            }
          >
            <Engineers queue={queue} required saved={item.assignee} />
          </Action>
          {url.includes("/support/") ? (
            <Action
              label="Escalate"
              refresh={update}
              submit={(d) => post({ ...d, kind: "Escalation" })}
            >
              <label>
                Reason
                <input name="note" required />
              </label>
            </Action>
          ) : (
            <>
              <Action
                label="Schedule activation"
                refresh={update}
                submit={(d) =>
                  post({
                    kind: "Schedule",
                    deadline: new Date(d.date).toISOString(),
                  })
                }
              >
                <label>
                  Go-live time
                  <input name="date" required type="datetime-local" />
                </label>
              </Action>
              <p>
                Outstanding ·{" "}
                {data?.pending.join(", ") || "No remaining checks"}
              </p>
              {Object.entries(checks).map(([kind, options]) => (
                <details key={kind}>
                  <summary>{kind} · Record progress</summary>
                  <Action
                    label={"Record " + kind}
                    refresh={update}
                    reset={false}
                    submit={(d) =>
                      post({
                        kind,
                        label: d.label || d.other,
                        result: d.result,
                        note: d.note,
                        expected: d.expected || null,
                        assignee: Number(d.assignee) || item.assignee || null,
                        deadline: d.deadline
                          ? new Date(d.deadline).toISOString()
                          : null,
                      })
                    }
                  >
                    <label>
                      Check
                      <select
                        name="label"
                        onChange={(e) => setCustom(e.target.value ? "" : kind)}
                      >
                        {options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                        <option value="">Custom task</option>
                      </select>
                    </label>
                    {custom === kind && (
                      <label>
                        Task name
                        <input name="other" required />
                      </label>
                    )}
                    <label>
                      Result
                      <select name="result">
                        {(kind === "Test"
                          ? ["Pass", "Fail"]
                          : ["Started", "Done", "Blocked"]
                        ).map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Task owner (defaults to project engineer)
                      <select name="assignee">
                        <option value="">Project engineer</option>
                        {queue.engineers.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Task due date
                      <input name="deadline" type="datetime-local" />
                    </label>
                    {kind === "Test" && (
                      <label>
                        Expected result
                        <input name="expected" required maxLength={1000} />
                      </label>
                    )}
                    <label>
                      {kind === "Test"
                        ? "Actual result and notes"
                        : "Technical details or evidence reference"}
                      <textarea name="note" required maxLength={3000} />
                    </label>
                  </Action>
                </details>
              ))}
              {review && approval && queue.approvals.includes(approval) && (
                <Action
                  label={"Record " + approval}
                  refresh={update}
                  submit={(d) =>
                    post({ ...d, kind: "Approval", label: approval })
                  }
                >
                  <label>
                    Approver and acceptance reference
                    <input name="note" required />
                  </label>
                </Action>
              )}
            </>
          )}
        </>
      )}
      {edit && (
        <Action
          label={item.status === "Live" ? "Log monitoring" : "Add comment"}
          refresh={update}
          submit={(d) =>
            post({
              ...d,
              kind: item.status === "Live" ? "Monitoring" : "Comment",
            })
          }
        >
          <label>
            Update
            <textarea name="note" required maxLength={3000} />
          </label>
        </Action>
      )}
      <h3>History & evidence</h3>
      {data?.events
        .slice()
        .reverse()
        .map((e) => (
          <section key={e.id}>
            <small>
              {dateTime(e.occurred_at)} · {e.full_name}
            </small>
            <div>
              {e.kind} · {e.label} · {e.result}
            </div>
            {e.responsible && (
              <small>
                Task owner #{e.responsible} / Due {dateTime(e.due_at)}
              </small>
            )}
            {e.expected && <p>Expected: {e.expected}</p>}
            <p>{e.note}</p>
            {e.document_id ? (
              <Action
                label={"Download " + e.filename}
                submit={async () => {
                  const result = await api.get(
                    url + "/evidence/" + e.document_id,
                    {
                      responseType: "blob",
                    },
                  );
                  const link = document.createElement("a");
                  link.href = URL.createObjectURL(result.data);
                  link.download = e.filename || "evidence";
                  link.click();
                  window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
                }}
              />
            ) : (
              edit && (
                <details>
                  <summary>Attach evidence</summary>
                  <Action
                    label="Attach file"
                    refresh={refresh}
                    submit={(_, form) =>
                      api.post(url + "/evidence/" + e.id, new FormData(form))
                    }
                  >
                    <label>
                      Up to 2 MiB · Remove secrets first
                      <input type="file" required name="file" />
                    </label>
                  </Action>
                </details>
              )
            )}
          </section>
        ))}
    </div>
  );
}

export function WorkQueue({ kind }: { kind: Kind }) {
  const { search } = useLocation();
  return <ScopedQueue key={kind + search} kind={kind} params={new URLSearchParams(search)} />;
}

function ScopedQueue({kind, params}: {kind: Kind; params: URLSearchParams}) {
  const { user } = useAuth();
  const url = "/work/" + kind;
  const account = params.get("account");
  const project = params.get("project");
  const [customer, setCustomer] = useState(params.get("account") || "");
  const { data: workspace, error: problem, refresh: reloadProjects } = useData<{
    accounts: { id: number; company_name: string; status: string }[];
    records: { code: string; name: string; account_id: number }[];
  }>("/projects");
  const { data: queue, error, refresh } = useData<Queue>(url);
  const onboarding = kind === "onboarding";
  const [open, setOpen] = useState<number>(Number(params.get("item")) || 0);
  const [filter, setFilter] = useState("");
  const editor = [
    "Super Admin",
    "Account Manager",
    onboarding ? "Implementation Engineer" : "Support Engineer",
  ].includes(user?.role ?? "");
  const accounts = workspace?.accounts.filter(a =>
    (!account || a.id === Number(account)) && (!onboarding || a.status === "prospect")
  ) ?? [];
  const projects = workspace?.records.filter(r => r.account_id === Number(customer)) ?? [];
  const invalidProject = project && !projects.some(r => r.code === project);
  const items = queue?.items.filter(i =>
    (!params.has("item") || i.id === Number(params.get("item"))) && (!account || i.account_id === Number(account)) && (!project || i.project_code === project)
  ) ?? [];
  return (
    <div className="crm-layout">
      <Sidebar />
      <main className="crm-main operations">
        <h1>{onboarding ? "Customer Onboarding" : "Support Cases"}</h1>
        <p>
          {queue?.steps.join(" → ")} ·{" "}
          {items.filter((i) => !i.completed_at).length} pending
        </p>
        {(error || problem) && <p role="alert">{error || problem}</p>}
        {project && <p>Project · {project}</p>}
        {queue && workspace &&
          editor && !params.has("item") &&
          (invalidProject ? <p role="alert">This project is unavailable for this account.</p> : accounts.length ? (
            <Action
              label={onboarding ? "Start onboarding" : "Create case"}
              refresh={refresh}
              submit={async (d) => {
                const r = await api.post(url, {
                  account_id: Number(d.account),
                  project_code: d.project_code || null,
                  title: d.title,
                  details: d.details,
                  category: d.category,
                  priority: d.priority || "normal",
                  auto_assign: d.assignee === "auto",
                  assignee: Number(d.assignee) || null,
                  deadline: d.deadline
                    ? new Date(d.deadline).toISOString()
                    : null,
                });
                if (onboarding) reloadProjects();
                setOpen(r.data.id);
              }}
            >
              <label>
                Customer account
                <select
                  name="account"
                  required
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                >
                  <option value="" disabled>
                    Select account
                  </option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.company_name} (#{a.id})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Linked project
                <select
                  key={customer}
                  name="project_code"
                  defaultValue={project || ""}
                >
                  {!project && <option value="">Account only</option>}
                  {projects.filter(r => !project || r.code === project)
                    .map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {onboarding ? "Integration project" : "Issue summary"}
                <input required minLength={2} maxLength={200} name="title" />
              </label>
              <label>
                {onboarding ? "ERP / integration type" : "Issue category"}
                <input
                  list="work-types"
                  name="category"
                  required
                  defaultValue="General"
                  maxLength={100}
                />
                <datalist id="work-types">
                  {[
                    "EmaraTax",
                    "Peppol",
                    "Sandbox access",
                    "API integration",
                    "SFTP",
                    "ERP integration",
                    "Invoice validation",
                    "Production access",
                    "Billing and renewal",
                    "Training",
                    "General",
                  ].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </datalist>
              </label>
              <Engineers queue={queue} />
              {onboarding ? (
                <label>
                  Target activation
                  <input name="deadline" type="datetime-local" />
                </label>
              ) : (
                <label>
                  Priority and SLA
                  <select name="priority" defaultValue="normal">
                    <option value="urgent">Urgent · 2 hours</option>
                    <option value="high">High · 8 hours</option>
                    <option value="normal">Normal · 24 hours</option>
                    <option value="low">Low · 72 hours</option>
                  </select>
                </label>
              )}
              <label>
                Details · Never enter credentials
                <textarea name="details" maxLength={5000} />
              </label>
            </Action>
          ) : (
            <p>
              {onboarding
                ? "Only prospect accounts can start onboarding."
                : "Add an account to create a ticket."}
            </p>
          ))}
        <label>
          Filter by status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All records</option>
            {queue?.steps.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {queue && items
          .filter((i) => !filter || i.status === filter)
          .map((i) => {
            const department = onboarding ? "Implementation Engineer" : "Support Engineer";
            const eligible = queue.engineers.some(e=>e.id === i.assignee);
            const needsEngineer = !eligible && !["Live","Resolved","Closed"].includes(i.status);
            const mismatch = onboarding && i.status !== "Live" && i.account_status !== "onboarding";
            const next = queue.steps[queue.steps.indexOf(i.status) + 1];
            const edit =
              editor &&
              (!user?.role.endsWith("Engineer") ||
                !i.assignee ||
                i.assignee === user.id);
            return (
              <article key={i.id}>
                <small>
                  #{i.id} · {i.company_name} · {i.category} ·{" "}
                  {i.engineer ? i.engineer + " #" + i.assignee : "Unassigned"}
                </small>
                <h2>{i.title}</h2>
                {i.project_code && (
                  <a href={"/projects?id=" + i.project_code}>
                    {i.project_code}
                  </a>
                )}
                <p>{i.details}</p>
                <strong>{i.status}</strong>
                {!onboarding && i.priority} {i.escalated && " · Escalated"}
                <p>
                  {i.deadline && (i.overdue ? "Overdue · " : "Due · ")}
                  {i.deadline && dateTime(i.deadline)}
                  {i.completed_at && " · Completed " + dateTime(i.completed_at)}
                </p>
                <button
                  type="button"
                  onClick={() => setOpen(open === i.id ? 0 : i.id)}
                >
                  {open === i.id ? "Hide details" : "Details & history"}
                </button>
                {needsEngineer && <p role="alert">
                  {i.assignee ? "The saved engineer is inactive or has a different role. " : "No engineer assigned to this record. "}
                  {!queue.engineers.length ? "Ask an administrator to activate a " + department + "." :
                    edit ? "Open Details & history, choose a " + department + " and click Assign engineer." :
                    "Ask an administrator to assign a " + department + "."}
                </p>}
                {mismatch && <p role="alert">Customer status is {i.account_status}. Review the account before continuing onboarding.</p>}
                {open === i.id && (
                  <WorkDetail
                    key={i.status}
                    item={i}
                    url={url + "/" + i.id}
                    edit={edit}
                    queue={queue}
                    reload={refresh}
                  />
                )}
                {edit && i.status === "In progress" && (
                  <Action
                    label="Resolve case"
                    refresh={refresh}
                    submit={(d) =>
                      api.patch(url + "/" + i.id, {
                        status: "Resolved",
                        note: d.note,
                      })
                    }
                  >
                    <label>
                      Resolution notes
                      <textarea name="note" required />
                    </label>
                  </Action>
                )}
                {edit && next && !mismatch && !(needsEngineer && (onboarding || next === "Assigned")) && (
                  <Action
                    label={"Move to " + next}
                    refresh={refresh}
                    submit={(d) =>
                      api.patch(url + "/" + i.id, {
                        status: next,
                        note: d.note || "",
                      })
                    }
                  >
                    {next === "Resolved" && (
                      <label>
                        Resolution notes
                        <textarea name="note" required />
                      </label>
                    )}
                  </Action>
                )}
              </article>
            );
          })}
      </main>
    </div>
  );
}
