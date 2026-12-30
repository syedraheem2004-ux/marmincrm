import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api, useData, dateTime, message } from "../services/workspace";
import { useAuth } from "../context/useAuth";
import Action from "../components/Action";
import type { Workspace, RecordData as Project } from "./Desk";
import "./Personal.css";

export type Task = {
  id: number;
  version: number;
  account_id: number;
  project: string;
  title: string;
  due: string;
  priority: string;
  waiting: boolean;
  notes: string;
  repeat: number;
  done: boolean;
};
type Work = {
  id: number;
  account_id: number;
  kind: string;
  company_name: string;
  project_code?: string;
  title: string;
  status: string;
  deadline: string;
  completed_at?: string;
  priority: string;
  overdue: boolean;
  details: string;
  category: string;
};
type Props = { d: Workspace; refresh: () => void };
type Evt = {
  id: number;
  kind: string;
  occurred_at: string;
  label: string;
  note: string;
  result: string;
  document_id?: number;
  filename?: string;
};
const stamp = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return stamp(d);
};
const diff = (date: string) =>
  Math.round((Date.parse(date) - Date.parse(day())) / 86400000);
const projectLink = (p: string, tab = "Details") =>
  "/projects?id=" + encodeURIComponent(p) + "&tab=" + tab;
const ticketLink = (w: Work) => "/" + w.kind + "?item=" + w.id;
const client = (d: Workspace, id: number) =>
  d.accounts.find((a) => a.id === id)?.company_name || "Archived customer";
const done = (p: Project) => ["Go-live", "Live", "Completed"].includes(p.phase);
import { limits, readPrefs } from "./reminders";
function milestones(p: Project) {
  const c = p.checklist;
  return [
    ["Customer details", c?.customer],
    ["Requirements", c?.requirements],
    ["ERP", c?.erp === "N/A" ? null : c?.erp === "Done"],
    ["Sandbox", p.sandbox === "Yes"],
    [
      "API integration",
      c?.integration === "N/A" ? null : c?.integration === "Done",
    ],
    ["Entities", p.scope > 0 && p.onboarded === p.scope],
    ["Testing", c?.testing],
    ["Training", c?.training_na ? null : p.training],
    ["Customer acceptance", c?.acceptance],
    ["Production", p.production === "Yes"],
    ["Go-live", done(p) && !!p.live && String(p.live) <= day()],
  ] as const;
}
const percent = (p: Project) => {
  const m = milestones(p).filter((x) => x[1] !== null);
  return Math.round((100 * m.filter((x) => x[1]).length) / m.length);
};
export function Progress({ p }: { p: Project }) {
  const value = percent(p);
  return (
    <div className="track">
      <progress max={100} value={value} />
      <strong>{value}%</strong>
    </div>
  );
}
export function Onboard({ p, refresh }: { p: Project; refresh: () => void }) {
  const c = p.checklist;
  const work = useData<{ items: Work[] }>("/work/onboarding");
  return (
    <div className="personal">
      <h2>Implementation checklist</h2>
      <Progress p={p} />
      <p>
        Record confirmed steps. Optional steps marked N/A are excluded. Saving
        here updates the project and any linked onboarding stage.
      </p>
      <Action
        key={p.version}
        label="Save progress"
        refresh={() => {
          refresh();
          work.refresh();
        }}
        reset={false}
        submit={async (v) => {
          const checklist = {
            customer: !!v.customer,
            requirements: !!v.requirements,
            testing: !!v.testing,
            acceptance: !!v.acceptance,
            training_na: v.training === "N/A",
            erp: v.erp,
            integration: v.integration,
          };
          const fields = {
            checklist,
            training: v.training === "Done",
            sandbox: v.sandbox,
            production: v.production,
            live: v.live || null,
            phase: v.phase,
          };
          await api.post("/projects", [
            {
              code: p.code,
              account_id: p.account_id,
              version: p.version,
              fields,
              note: v.note,
            },
          ]);
        }}
      >
        <div className="fields">
          {(["customer", "requirements", "testing", "acceptance"] as const).map(
            (k, i) => (
              <label key={k}>
                <input type="checkbox" name={k} defaultChecked={c?.[k]} />{" "}
                {
                  [
                    "Customer details collected",
                    "Requirements confirmed",
                    "Testing completed",
                    "Customer acceptance recorded",
                  ][i]
                }
              </label>
            ),
          )}
          {(["erp", "integration", "training"] as const).map((k, i) => (
            <label key={k}>
              {["ERP confirmed", "API integration", "Platform training"][i]}
              <select
                name={k}
                defaultValue={
                  k === "training"
                    ? c?.training_na
                      ? "N/A"
                      : p.training
                        ? "Done"
                        : "Pending"
                    : c?.[k]
                }
              >
                {["Pending", "Done", "N/A"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          {["sandbox", "production"].map((k) => (
            <label key={k}>
              {k === "sandbox" ? "Sandbox access" : "Production access"}
              <select name={k} defaultValue={String(p[k] || "")}>
                <option value="">Unconfirmed</option>
                <option>Yes</option>
                <option>No</option>
              </select>
            </label>
          ))}
          <label>
            Go-live date
            <input
              type="date"
              name="live"
              defaultValue={String(p.live || "")}
            />
          </label>
          <label>
            Phase
            <select name="phase" defaultValue={p.phase}>
              {Array.from(
                new Set([
                  "Created",
                  "Requirements",
                  "Gap Analysis",
                  "Sandbox",
                  "Integration",
                  "UAT",
                  "Production readiness",
                  "Go-live",
                  "Completed",
                  p.phase,
                ]),
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Progress note
            <input name="note" maxLength={300} />
          </label>
        </div>
        <p>
          <Link to={projectLink(p.code, "EmaraTax")}>Manage entities</Link> ·{" "}
          {p.onboarded} of {p.scope} completed
        </p>
      </Action>
      {work.data?.items
        .filter((w) => w.project_code === p.code)
        .map((w) => (
          <p key={w.id}>
            <Link to={ticketLink(w)}>
              Onboarding history #{w.id} · {w.title}
            </Link>{" "}
            · {w.status}
          </p>
        ))}
    </div>
  );
}

export function Contract({ p }: { p: Project }) {
  const used = p.consumed,
    vol = p.volume;
  return (
    <div className="tools">
      <strong>
        {used == null || vol == null
          ? "Enter volume and usage to calculate balance"
          : vol - used < 0
            ? used - vol + " over contract"
            : vol - used + " documents remaining"}
      </strong>
      {vol != null && vol > 0 && used != null && (
        <span>{Math.round((used * 100) / vol)}% used</span>
      )}
      <span>
        {p.remaining == null
          ? "No renewal date"
          : p.remaining < 0
            ? "Expired"
            : p.remaining + " days to renewal"}
      </span>
      <Link to={projectLink(p.code, "Activity")}>Renewal history</Link>
    </div>
  );
}

function TaskForm({
  d,
  task,
  refresh,
  project,
  account,
}: {
  d: Workspace;
  task?: Task;
  refresh: () => void;
  project?: string;
  account?: number;
}) {
  const [id, set] = useState(
    task?.account_id ||
      account ||
      d.records.find((p) => p.code === project)?.account_id ||
      0,
  );
  const [saved, notice] = useState(false);
  return (
    <Action
      label={task ? "Save follow-up" : "Add follow-up"}
      refresh={refresh}
      reset={false}
      submit={async (v, f) => {
        const payload = {
          ...v,
          account_id: Number(v.account_id),
          repeat: Number(v.repeat),
          waiting: !!v.waiting,
        };
        if (task)
          await api.patch("/personal/tasks/" + task.id, {
            version: task.version,
            task: payload,
          });
        else {
          await api.post("/personal/tasks", payload);
          f.reset();
          set(
            account ||
              d.records.find((p) => p.code === project)?.account_id ||
              0,
          );
        }
        notice(true);
      }}
    >
      <div className="fields" onChange={() => notice(false)}>
        <label>
          Customer
          <select
            name="account_id"
            value={id || ""}
            required
            onChange={(e) => set(Number(e.target.value))}
          >
            <option value="">Select customer</option>
            {d.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.company_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Project
          <select
            name="project"
            key={id}
            defaultValue={task?.project || project || ""}
          >
            <option value="">Customer only</option>
            {d.records
              .filter((p) => p.account_id === id)
              .map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} · {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Task
          <input
            name="title"
            required
            maxLength={240}
            defaultValue={task?.title}
          />
        </label>
        <label>
          Follow-up date
          <input
            name="due"
            required
            type="date"
            defaultValue={task?.due || day()}
          />
        </label>
        <label>
          Priority
          <select name="priority" defaultValue={task?.priority || "Normal"}>
            <option>High</option>
            <option>Normal</option>
            <option>Low</option>
          </select>
        </label>
        <label>
          Repeat every N days (0 for once)
          <input
            type="number"
            name="repeat"
            min={0}
            max={365}
            defaultValue={task?.repeat || 0}
            required
          />
        </label>
        <label>
          Notes
          <input name="notes" defaultValue={task?.notes} maxLength={1500} />
        </label>
        <label>
          <input
            type="checkbox"
            name="waiting"
            defaultChecked={task?.waiting}
          />{" "}
          Waiting for customer
        </label>
      </div>
      {saved && <p role="status">Follow-up saved</p>}
    </Action>
  );
}
export function Tasks({
  d,
  refresh,
  project,
  account,
}: Props & { project?: string; account?: number }) {
  const tasks = useData<Task[]>("/personal/tasks");
  const [params] = useSearchParams();
  const [view, set] = useState(params.get("filter") || "Open");
  const [error, notice] = useState("");
  const rows = (tasks.data || []).filter(
    (t) =>
      (!project || project === t.project) &&
      (!account || account === t.account_id),
  );
  const visible = rows.filter((t) =>
    view === "Completed"
      ? t.done
      : !t.done &&
        (view === "Open" ||
          (view === "Today" && t.due === day()) ||
          (view === "Tomorrow" && t.due === day(1)) ||
          (view === "Next 7 days" && t.due >= day() && t.due <= day(7)) ||
          (view === "Overdue" && t.due < day()) ||
          (view === "Upcoming" && t.due > day()) ||
          (view === "Waiting" && t.waiting)),
  );
  const update = async (t: Task, complete: boolean) => {
    const { id, version, done: _, ...value } = t;
    try {
      notice("");
      await api.patch(
        "/personal/tasks/" + id,
        complete
          ? { version, done: true }
          : { version, task: { ...value, due: day(1) } },
      );
      tasks.refresh();
    } catch (e) {
      notice(message(e));
    }
  };
  return (
    <div className="personal">
      <details className="panel" open={params.has("add")}>
        <summary>New follow-up</summary>
        <TaskForm
          d={d}
          refresh={tasks.refresh}
          project={project || params.get("project") || ""}
          account={account || Number(params.get("account"))}
        />
      </details>
      <div className="tools">
        {[
          "Open",
          "Today",
          "Tomorrow",
          "Next 7 days",
          "Overdue",
          "Upcoming",
          "Waiting",
          "Completed",
        ].map((v) => (
          <button
            key={v}
            className={view === v ? "" : "quiet"}
            onClick={() => set(v)}
          >
            {v}
          </button>
        ))}
      </div>
      {(error || tasks.error) && <p role="alert">{error || tasks.error}</p>}
      {visible.map((t) => (
        <section key={t.id + "-" + t.version} className="panel">
          <b>{t.title}</b> ·{" "}
          <Link to={"/projects?account=" + t.account_id}>
            {client(d, t.account_id)}
          </Link>{" "}
          {t.project && <Link to={projectLink(t.project)}>{t.project}</Link>}
          <p className={!t.done && t.due < day() ? "late" : ""}>
            {t.due} · {t.priority} {t.waiting && " · Waiting for customer"}{" "}
            {t.repeat > 0 && " · Every " + t.repeat + " days"}
          </p>
          <p>{t.notes}</p>
          {!t.done && (
            <>
              <div className="tools">
                <button onClick={() => update(t, true)}>Complete</button>
                <button className="quiet" onClick={() => update(t, false)}>
                  Move to tomorrow
                </button>
              </div>
              <details>
                <summary>Edit or reschedule</summary>
                <TaskForm d={d} task={t} refresh={tasks.refresh} />
              </details>
            </>
          )}
        </section>
      ))}
      {!visible.length && tasks.data && (
        <p>No dated follow-ups in this view.</p>
      )}
      {!project &&
        ["Open", "Completed"].includes(view) &&
        d.records
          .filter((p) => !account || p.account_id === account)
          .flatMap((p) =>
            p.tasks.map((t, i) =>
              t.done === (view === "Completed") ? (
                <section className="panel" key={p.code + i}>
                  <Link to={projectLink(p.code, "Tasks")}>{p.code}</Link> ·{" "}
                  {t.title}{" "}
                  {!t.done && (
                    <Action
                      label="Complete task"
                      refresh={refresh}
                      submit={() =>
                        api.post("/projects", [
                          {
                            code: p.code,
                            account_id: p.account_id,
                            version: p.version,
                            done: i,
                          },
                        ])
                      }
                    />
                  )}
                </section>
              ) : null,
            ),
          )}
    </div>
  );
}

function Ticket({ w, refresh }: { w: Work; refresh: () => void }) {
  const historic = w.kind === "onboarding";
  const url = "/work/" + w.kind + "/" + w.id;
  const { data, error, refresh: reload } = useData<{ events: Evt[] }>(url);
  const transitions: Record<string, string[]> = {
    New: ["In progress", "Resolved"],
    Assigned: ["In progress", "Resolved"],
    "In progress": ["Awaiting customer", "Resolved"],
    "Awaiting customer": ["In progress", "Resolved"],
    Resolved: ["Closed", "In progress"],
    Closed: ["In progress"],
  };
  const stages = ["Requirements", "Integration", "Testing", "Live"];
  const next = historic
    ? w.project_code
      ? []
      : stages.slice(stages.indexOf(w.status) + 1, stages.indexOf(w.status) + 2)
    : transitions[w.status] || [];
  const update = () => {
    refresh();
    reload();
  };
  const [problem, set] = useState("");
  return (
    <section className="panel" key={w.status}>
      <h2>
        #{w.id} · {w.title}
      </h2>
      <Link to={"/projects?account=" + w.account_id}>{w.company_name}</Link> ·{" "}
      {w.category} · {w.status}
      {w.project_code && (
        <p>
          <Link
            to={projectLink(
              w.project_code,
              historic ? "Onboarding" : "Details",
            )}
          >
            {historic ? "Manage project onboarding" : "Project"} ·{" "}
            {w.project_code}
          </Link>
        </p>
      )}
      <p>{w.details}</p>
      {!historic && (
        <p className={w.overdue && !w.completed_at ? "late" : ""}>
          {w.priority} ·{" "}
          {w.completed_at
            ? "Completed " + dateTime(w.completed_at)
            : (w.overdue ? "Overdue · " : "Due · ") + dateTime(w.deadline)}
        </p>
      )}
      <div className="tools">
        {next.map((status) => (
          <Action
            key={status}
            label={
              status === "In progress" &&
              ["Closed", "Resolved"].includes(w.status)
                ? "Reopen"
                : "Move to " + status
            }
            refresh={update}
            submit={(v) => api.patch(url, { status, note: v.note || "" })}
          >
            {["Resolved", "Live"].includes(status) && (
              <label>
                {historic
                  ? "Acceptance and activation confirmation"
                  : "Resolution notes"}
                <input name="note" required maxLength={3000} />
              </label>
            )}
          </Action>
        ))}
      </div>
      <Action
        label="Add note"
        refresh={reload}
        submit={(v) =>
          api.post(url + "/events", { kind: "Comment", note: v.note })
        }
      >
        <label>
          Update
          <input name="note" required maxLength={3000} />
        </label>
      </Action>
      <h3>History and evidence</h3>
      {(error || problem) && <p role="alert">{error || problem}</p>}
      {data?.events
        .slice()
        .reverse()
        .map((e) => (
          <p key={e.id}>
            {dateTime(e.occurred_at)} · {e.kind} · {e.label} · {e.result}{" "}
            {e.note}
            {e.document_id && (
              <button
                onClick={async () => {
                  try {
                    const res = await api.get(
                      url + "/evidence/" + e.document_id,
                      { responseType: "blob" },
                    );
                    download(res.data, e.filename || "evidence");
                  } catch (err) {
                    set(message(err));
                  }
                }}
              >
                Download {e.filename}
              </button>
            )}
          </p>
        ))}
    </section>
  );
}
function Support({ d }: Props) {
  const [params] = useSearchParams();
  const historical = location.pathname === "/onboarding";
  const url = historical ? "/work/onboarding" : "/work/support";
  const [id, select] = useState(Number(params.get("account")));
  const [filter, set] = useState(params.get("filter") || "All");
  const [search, find] = useState("");
  const { data, error, refresh } = useData<{ items: Work[] }>(url);
  const [created, notice] = useState<number>();
  const items =
    data?.items.filter(
      (w) =>
        (!params.has("item") || Number(params.get("item")) === w.id) &&
        (!params.has("project") || params.get("project") === w.project_code) &&
        (!params.has("account") ||
          Number(params.get("account")) === w.account_id) &&
        (filter === "All" ||
          filter === w.status ||
          (filter === "Open" && !w.completed_at) ||
          (filter === "Overdue" && w.overdue && !w.completed_at)) &&
        [w.title, w.company_name, w.project_code, w.id]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) || [];
  return (
    <div className="personal">
      <h1>{historical ? "Onboarding history" : "Support tickets"}</h1>
      {historical ? (
        <p>
          Use the Onboarding tab inside each project. Prior records and evidence
          remain available here. Unlinked records can be finished below.
        </p>
      ) : (
        !params.has("item") && (
          <details
            className="panel"
            open={params.has("project") || params.has("add")}
          >
            <summary>New ticket</summary>
            <Action
              label="Create ticket"
              reset={false}
              refresh={refresh}
              submit={async (v, f) => {
                const res = await api.post(url, {
                  ...v,
                  account_id: Number(v.account_id),
                  project_code: v.project_code || null,
                });
                notice(res.data.id);
                f.reset();
                select(Number(params.get("account")));
              }}
            >
              <div className="fields">
                <label>
                  Customer
                  <select
                    required
                    name="account_id"
                    value={id || ""}
                    onChange={(e) => select(Number(e.target.value))}
                  >
                    <option value="">Select customer</option>
                    {d.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Project
                  <select
                    name="project_code"
                    key={id}
                    defaultValue={params.get("project") || ""}
                  >
                    <option value="">Customer only</option>
                    {d.records
                      .filter((p) => p.account_id === id)
                      .map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.code} · {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Issue summary
                  <input name="title" required minLength={2} maxLength={200} />
                </label>
                <label>
                  Category
                  <input
                    name="category"
                    required
                    defaultValue="General"
                    maxLength={100}
                  />
                </label>
                <label>
                  Priority and SLA
                  <select name="priority" defaultValue="normal">
                    <option value="urgent">Urgent · 2 hours</option>
                    <option value="high">High · 8 hours</option>
                    <option value="normal">Normal · 24 hours</option>
                    <option value="low">Low · 72 hours</option>
                  </select>
                </label>
                <label>
                  Description
                  <textarea name="details" maxLength={5000} />
                </label>
              </div>
            </Action>
          </details>
        )
      )}
      {created && (
        <p role="status">
          <Link to={"/support?item=" + created}>Ticket #{created} created</Link>
        </p>
      )}
      <div className="tools">
        <Link to={url}>All records</Link>
        <input
          placeholder="Find by customer, ID or title"
          value={search}
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label="Status filter"
          value={filter}
          onChange={(e) => set(e.target.value)}
        >
          {Array.from(
            new Set([
              "All",
              "Open",
              "Overdue",
              ...(data?.items.map((w) => w.status) || []),
            ]),
          ).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && !items.length && <p>No matching records</p>}
      {items.map((w) =>
        params.has("item") ? (
          <Ticket key={w.id + w.status} w={w} refresh={refresh} />
        ) : (
          <div className="panel" key={w.id}>
            <Link to={ticketLink(w)}>
              #{w.id} · {w.title}
            </Link>{" "}
            · {w.company_name} · {w.status}{" "}
            <span className={w.overdue && !w.completed_at ? "late" : ""}>
              {w.deadline &&
                !w.completed_at &&
                (w.overdue ? "Overdue " : "Due ") + dateTime(w.deadline)}
            </span>
          </div>
        ),
      )}
    </div>
  );
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function Settings({ d }: Props) {
  const { user, logout } = useAuth();
  const [prefs, set] = useState(readPrefs(d.me));
  const [notice, say] = useState("");
  const { data } = useData<
    {
      recorded_at: string;
      resource: string;
      record_id: number;
      operation: string;
    }[]
  >("/personal/history");
  return (
    <div className="personal">
      <h1>Settings</h1>
      <section className="panel">
        <h2>{user?.full_name}</h2>
        <p>{user?.email} · Single administrator</p>
        <details>
          <summary>Change password and sign out</summary>
          <Action
            label="Change password"
            submit={async (v) => {
              await api.post("/personal/password", v);
              logout();
            }}
          >
            <label>
              Current password
              <input
                name="current"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            <label>
              New password
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
          </Action>
        </details>
      </section>
      <section className="panel">
        <h2>Reminder thresholds</h2>
        <p>Saved in this browser. Dates use your local calendar.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (prefs.urgent > prefs.soon || prefs.soon > prefs.renewal) {
              say("Check renewal thresholds. Urgent must be shortest.");
              return;
            }
            localStorage.setItem("solo." + d.me, JSON.stringify(prefs));
            say("Preferences saved");
          }}
        >
          <div className="fields">
            {(Object.keys(limits) as (keyof typeof limits)[]).map((k, i) => (
              <label key={k}>
                {
                  [
                    "Inactive days",
                    "Renewal notice days",
                    "Renewal soon days",
                    "Urgent renewal days",
                    "Usage warning (%)",
                    "Launch notice days",
                  ][i]
                }
                <input
                  type="number"
                  required
                  min={1}
                  max={k === "usage" ? 100 : 365}
                  defaultValue={prefs[k]}
                  onChange={(e) =>
                    set({ ...prefs, [k]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
          <button>Save preferences</button>
        </form>
        <p role="status">{notice}</p>
      </section>
      <section className="panel">
        <h2>Data and activity</h2>
        <p>
          Use Reports for Excel exports. For a full database backup, follow the
          local backup instructions in the README. Protect downloaded files.
        </p>
        <details>
          <summary>Recent database activity</summary>
          {data?.map((r, i) => (
            <p key={i}>
              {dateTime(r.recorded_at)} · {r.operation} · {r.resource} #
              {r.record_id}
            </p>
          ))}
        </details>
        <Action
          label="Process approved local mail"
          submit={async () => {
            const result = await api.post("/automation/run");
            say("Processed " + result.data.delivered + " local deliveries");
          }}
        />
      </section>
    </div>
  );
}

type Reminder = { title: string; to: string; when: string; kind: string };
function events(d: Workspace, tasks: Task[], tickets: Work[]) {
  const result: Reminder[] = [];
  const prefs = readPrefs(d.me);
  for (const p of d.records) {
    const add = (kind: string, tab: string, when = day()) =>
      result.push({ kind, title: p.name, to: projectLink(p.code, tab), when });
    const renewal = String(p.renewal || "");
    if (renewal) {
      const days = diff(renewal);
      add(
        days < 0
          ? "Renewal overdue"
          : days <= prefs.urgent
            ? "Urgent renewal"
            : days <= prefs.soon
              ? "Renew soon"
              : "Renewal",
        "Billing",
        renewal,
      );
    }
    if (p.contract_end && p.contract_end !== renewal)
      add("Contract end", "Billing", p.contract_end);
    if (
      p.volume &&
      p.consumed != null &&
      100 * p.consumed >= prefs.usage * p.volume
    )
      add(
        "Usage " + Math.round((100 * p.consumed) / p.volume) + "%",
        "Billing",
      );
    if (p.payment === "Overdue") add("Payment overdue", "Billing");
    if (!done(p)) {
      if (p.onboarded < p.scope) add("Pending entities", "EmaraTax");
      if (!p.training && !p.checklist?.training_na)
        add("Training pending", "Training");
      if (p.estimated) add("Target date", "Onboarding", String(p.estimated));
      if (p.live)
        add(
          String(p.live) <= day() ? "Review go-live date" : "Go-live",
          "Production",
          String(p.live),
        );
      if (
        p.history[0] &&
        diff(stamp(new Date(p.history[0].at))) <= -prefs.stale
      )
        add("Follow up on inactivity", "Activity");
    }
    for (const task of p.tasks)
      if (!task.done)
        result.push({
          kind: "Project task",
          title: task.title,
          to: projectLink(p.code, "Tasks"),
          when: day(),
        });
  }
  for (const t of tasks)
    if (!t.done)
      result.push({
        title: t.title,
        kind: t.waiting ? "Waiting for customer" : t.priority + " priority",
        to: "/tasks?account=" + t.account_id,
        when: t.due,
      });
  for (const w of tickets)
    if (!w.completed_at && w.deadline)
      result.push({
        title: w.title,
        kind: w.overdue
          ? "Overdue ticket"
          : w.status === "Awaiting customer"
            ? "Customer response"
            : "Ticket",
        to: ticketLink(w),
        when: stamp(new Date(w.deadline)),
      });
  return result.sort((a, b) => a.when.localeCompare(b.when));
}
function Agenda({ items }: { items: Reminder[] }) {
  return (
    <>
      {items.map((a, i) => (
        <div className="agenda" key={i}>
          <span
            className={
              a.when < day() || /overdue|Urgent/.test(a.kind) ? "late" : "tag"
            }
          >
            {a.when} · {a.kind}
          </span>
          <Link to={a.to}>{a.title}</Link>
        </div>
      ))}
      {!items.length && <p>No matching reminders.</p>}
    </>
  );
}

function Calendar({ items }: { items: Reminder[] }) {
  const [month, set] = useState(day().slice(0, 7));
  const [selected, pick] = useState(day());
  const start = new Date(month + "-01T12:00:00");
  const length = new Date(
    start.getFullYear(),
    start.getMonth() + 1,
    0,
  ).getDate();
  return (
    <section className="panel">
      <div className="tools">
        <h2>Calendar</h2>
        <input
          type="month"
          aria-label="Calendar month"
          value={month}
          onChange={(e) => {
            if (e.target.value) {
              set(e.target.value);
              pick(e.target.value + "-01");
            }
          }}
        />
      </div>
      <div className="month">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((n) => (
          <small key={n}>{n}</small>
        ))}
        {Array.from({ length }, (_, i) => {
          const key = month + "-" + String(i + 1).padStart(2, "0");
          const total = items.filter((x) => x.when === key).length;
          return (
            <button
              key={key}
              aria-label={key}
              className={selected === key ? "" : total ? "marked" : "quiet"}
              style={
                i === 0
                  ? { gridColumnStart: ((start.getDay() + 6) % 7) + 1 }
                  : undefined
              }
              onClick={() => pick(key)}
            >
              {i + 1}
              {total > 0 && <small>{total}</small>}
            </button>
          );
        })}
      </div>
      <h3>{selected}</h3>
      <Agenda items={items.filter((x) => x.when === selected)} />
    </section>
  );
}
export function CustomerSummary({ d, id }: { d: Workspace; id: number }) {
  const projects = d.records.filter((p) => p.account_id === id);
  const tasks = useData<Task[]>("/personal/tasks");
  const tickets = useData<{ items: Work[] }>("/work/support");
  const next = tasks.data?.filter((t) => !t.done && t.account_id === id)[0];
  return (
    <section className="personal panel">
      <h2>Customer overview</h2>
      <div className="tools">
        <Link to={"/tasks?account=" + id + "&add=1"}>Schedule follow-up</Link>
        <Link to={"/support?account=" + id + "&add=1"}>Create ticket</Link>
        <Link to={"/operations?customer=" + id}>Communications</Link>
      </div>
      <p>
        {projects.length} projects ·{" "}
        {tickets.data?.items.filter(
          (w) => w.account_id === id && !w.completed_at,
        ).length ?? "…"}{" "}
        open tickets · Next follow-up{" "}
        {next ? (
          <Link to={"/tasks?account=" + id}>
            {next.title} · {next.due}
          </Link>
        ) : (
          "—"
        )}
      </p>
      {projects.map((p) => (
        <div className="agenda" key={p.code}>
          <Link to={projectLink(p.code)}>
            {p.name} · {p.phase}
          </Link>
          <Link to={projectLink(p.code, "EmaraTax")}>
            {p.onboarded}/{p.scope} entities
          </Link>
          <Link to={projectLink(p.code, "Billing")}>
            Renewal {String(p.renewal || "—")}
          </Link>
          <Link to={projectLink(p.code, "Activity")}>History</Link>
        </div>
      ))}
    </section>
  );
}
function Overview({ d, refresh }: Props) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const tasks = useData<Task[]>("/personal/tasks", 60000);
  const support = useData<{ items: Work[] }>("/work/support", 60000);
  const [view, set] = useState(params.get("view") || "List");
  const prefs = readPrefs(d.me);
  const [error, notice] = useState("");
  if (tasks.error || support.error)
    return <p role="alert">{tasks.error || support.error}</p>;
  if (!tasks.data || !support.data) return <p>Loading your work…</p>;
  const tickets = support.data.items;
  const list = events(d, tasks.data, tickets);
  const upcoming = list.filter(
    (a) =>
      diff(a.when) <=
      (a.kind.includes("enew") || a.kind === "Contract end"
        ? prefs.renewal
        : a.kind === "Go-live" || a.kind === "Target date"
          ? prefs.launch
          : 0),
  );
  const actions = upcoming.filter((a) => a.when <= day()).length;
  const reports = pathname === "/reports";
  const file = async () => {
    try {
      download(
        (await api.get("/projects/export", { responseType: "blob" })).data,
        "Marmin-projects.xlsx",
      );
    } catch (e) {
      notice(message(e));
    }
  };
  const report = () => {
    const values = [
      ["Date", "Activity", "Record"],
      ...list.map((i) => [i.when, i.kind, i.title]),
    ];
    const csv = values
      .map((row) =>
        row
          .map(
            (cell) =>
              '"' +
              (/^[\s]*[=+@-]/.test(cell) ? "'" : "") +
              cell.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    download(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
      "Marmin-agenda.csv",
    );
  };
  if (pathname === "/tasks")
    return (
      <div className="personal">
        <h1>Tasks &amp; follow-ups</h1>
        <div className="tools">
          {["List", "Calendar", "Timeline"].map((v) => (
            <button
              className={v === view ? "" : "quiet"}
              key={v}
              onClick={() => set(v)}
            >
              {v}
            </button>
          ))}
        </div>
        {view === "Calendar" ? (
          <Calendar items={list} />
        ) : view === "Timeline" ? (
          <section className="panel">
            <h2>Timeline</h2>
            <Agenda items={list} />
          </section>
        ) : (
          <Tasks
            d={d}
            refresh={refresh}
            account={Number(params.get("account"))}
          />
        )}
      </div>
    );
  const metrics: [string, number, string][] = [
    ["Customers", d.accounts.length, "/accounts"],
    ["Projects", d.records.length, "/projects"],
    [
      "Open tickets",
      tickets.filter((w) => !w.completed_at).length,
      "/support?filter=Open",
    ],
    [
      "Overdue tickets",
      tickets.filter((w) => !w.completed_at && w.overdue).length,
      "/support?filter=Overdue",
    ],
    [
      "Today’s follow-ups",
      tasks.data.filter((t) => !t.done && t.due === day()).length,
      "/tasks?filter=Today",
    ],
    [
      "Renewals due",
      d.records.filter(
        (r) => r.renewal && diff(String(r.renewal)) <= prefs.renewal,
      ).length,
      "/billing?view=Renewals+due",
    ],
  ];
  return (
    <div className="personal">
      <header className="greeting">
        <small>{day()} · MARMIN CONNECT</small>
        <h1>
          {reports ? "Reports & analytics" : "Welcome, " + user?.full_name}
        </h1>
        <p>
          {actions} reminders for today or earlier · {upcoming.length - actions}{" "}
          coming up · {d.records.filter(done).length} projects at go-live or
          completed
        </p>
        <div className="tools">
          {reports ? (
            <>
              <button onClick={file}>Export projects to Excel</button>
              <button onClick={report}>Export agenda CSV</button>
            </>
          ) : (
            <>
              <Link to="/projects">Projects</Link>
              <Link to="/projects?import=1">Import Excel</Link>
              <Link to="/tasks?add=1">New follow-up</Link>
              <Link to="/support?add=1">New ticket</Link>
              <Link to="/tasks?view=Calendar">Calendar</Link>
            </>
          )}
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="metrics">
        {metrics.map(([title, count, to]) => (
          <Link key={title} to={to} className="panel">
            {title}
            <strong>{count}</strong>
          </Link>
        ))}
      </div>
      {reports && (
        <div className="split">
          <section className="panel">
            <h2>Projects by phase</h2>
            {Array.from(new Set(d.records.map((p) => p.phase))).map((s) => (
              <p key={s}>
                <Link to={"/projects?view=" + encodeURIComponent(s)}>{s}</Link>{" "}
                · {d.records.filter((r) => r.phase === s).length}
              </p>
            ))}
          </section>
          <section className="panel">
            <h2>Service and delivery</h2>
            <p>
              {tickets.filter((w) => w.completed_at).length} tickets resolved or
              closed ·{" "}
              {tickets.filter((w) => w.completed_at && w.overdue).length}{" "}
              completed late
            </p>
            <p>
              {d.records.reduce((n, p) => n + p.onboarded, 0)} of{" "}
              {d.records.reduce((n, p) => n + p.scope, 0)} entities onboarded
            </p>
            <p>
              {tasks.data.filter((t) => t.done).length} follow-ups completed
            </p>
          </section>
        </div>
      )}
      <div className="split">
        <section className="panel" id="alerts">
          <h2>Needs attention · {upcoming.length}</h2>
          <Agenda items={upcoming.slice(0, 15)} />
          <Link to="/tasks?view=Timeline">Full timeline →</Link>
        </section>
        <section className="panel">
          <h2>Project progress</h2>
          {d.records.map((p) => (
            <div className="progressrow" key={p.code}>
              <Link to={projectLink(p.code, "Onboarding")}>{p.name}</Link> ·{" "}
              {p.phase}
              <Progress p={p} />
            </div>
          ))}
          <Link to="/onboarding">Review prior onboarding work</Link>
        </section>
      </div>
      <section className="panel">
        <h2>Recent activity</h2>
        {d.records
          .flatMap((p) => p.history.slice(0, 6).map((h) => ({ ...h, p })))
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 6)
          .map((h, i) => (
            <p key={i}>
              {dateTime(h.at)} ·{" "}
              <Link to={projectLink(h.p.code, "Activity")}>{h.p.name}</Link> ·{" "}
              {h.action || h.note}
            </p>
          ))}
      </section>
    </div>
  );
}
export function Personal(props: Props) {
  const { pathname } = useLocation();
  if (pathname === "/support" || pathname === "/onboarding")
    return <Support {...props} />;
  if (pathname === "/settings") return <Settings {...props} />;
  return <Overview {...props} />;
}
