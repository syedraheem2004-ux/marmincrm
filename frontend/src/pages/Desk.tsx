import { Fragment, useEffect, useState } from "react";
import { Navigate, Link, useLocation, useSearchParams } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/useAuth";
import { api, message, useData } from "../services/workspace";

import {emirates,isEmirate} from "../locations";
type Entity = Record<string, string | null>;
import {
  Personal,
  Onboard,
  Tasks,
  Progress,
  Contract,
  CustomerSummary,
} from "./Personal";
import { readPrefs } from "./reminders";
export type RecordData = {
  checklist?: {
    customer: boolean;
    requirements: boolean;
    testing: boolean;
    acceptance: boolean;
    training_na: boolean;
    erp: string;
    integration: string;
  };
  volume?: number | null;
  consumed?: number | null;
  contract_end?: string;
  payment?: string;
  code: string;
  name: string;
  account_id: number;
  version: number;
  training: boolean;
  scope: number;
  onboarded: number;
  remaining?: number;
  phase: string;
  team: string;
  status: string;
  entities?: Entity[];
  tasks: { title: string; done: boolean }[];
  history: { at: string; action: string; by: string; note: string }[];
  [key: string]: unknown;
};
export type Workspace = {
  me: number;
  employees: { id: number; full_name: string }[];
  accounts: {
    id: number;
    company_name: string;
    country: string;
    uae?: boolean;
    status: string;
  }[];
  records: RecordData[];
  fields: Record<string, string>;
  editable: string[];
  manage: boolean;
  phases: string[];
  states: string[];
};
type Patch = Record<string, unknown>;
type Preview = {
  row: number;
  error?: string;
  warnings?: string[];
  name?: string;
  change?: {
    account_id: number | null;
    code: string;
    fields: Patch;
    version: number;
  };
};
const dates = [
  "contract_start",
  "contract_end",
  "estimated",
  "live",
  "renewal",
];
const nums = ["consumed", "scope", "onboarded", "volume"];
const defaults = [
  "code",
  "name",
  "scope",
  "onboarded",
  "phase",
  "status",
  "team",
  "remaining",
];
const tabs = [
  "Details",
  "EmaraTax",
  "Training",
  "Production",
  "Billing",
  "Tasks",
  "Activity",
];
const today = () => new Date().toISOString().slice(0, 10);
function signals(p: RecordData) {
  const items = [];
  if (p.onboarded < p.scope) items.push("Pending EmaraTax");
  if (p.sandbox !== "Yes") items.push("Pending sandbox");
  if (!p.training && !p.checklist?.training_na) items.push("Pending training");
  if (p.estimated && String(p.estimated) < today() && !p.live)
    items.push("Overdue");
  if (p.remaining != null && p.remaining <= 90)
    items.push(
      p.remaining < 0
        ? "Expired"
        : p.remaining <= 30
          ? "Renewal ≤30 days"
          : p.remaining <= 60
            ? "Renewal ≤60 days"
            : "Renewal ≤90 days",
    );
  if (p.production === "Yes" && !p.live) items.push("Awaiting go-live");
  if (p.live && String(p.live) <= today())
    items.push(
      ["Go-live", "Completed", "Live"].includes(p.phase)
        ? "Live"
        : "Review go-live date",
    );
  return items;
}
function saved(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
}
function change(p: RecordData, fields: Patch) {
  return { account_id: p.account_id, code: p.code, version: p.version, fields };
}
export default function Desk() {
  const { pathname, search } = useLocation();
  const { user } = useAuth();
  const { data, error, refresh } = useData<Workspace>("/projects");
  return (
    <>
      <Sidebar workspace={data} />
      <main className="desk">
        {error && <p role="alert">{error}</p>}
        {data ? (
          <View
            key={pathname + search + user?.id}
            d={data}
            refresh={refresh}
            storage={"marmin." + user?.id + "."}
          />
        ) : (
          !error && "Loading projects…"
        )}
      </main>
    </>
  );
}

function View({
  d,
  refresh,
  storage,
}: {
  d: Workspace;
  refresh: () => void;
  storage: string;
}) {
  const [params, set] = useSearchParams();
  const solo = !!useAuth().user?.single_admin;
  const role = useAuth().user?.role || "";
  const cases = [
    "Super Admin",
    "Support Engineer",
    "Account Manager",
    "Management",
  ].includes(role);
  const onboarding = [
    "Super Admin",
    "Implementation Engineer",
    "Account Manager",
    "Management",
  ].includes(role);
  const { pathname } = useLocation();
  const billing = pathname === "/billing";
  const id = params.get("id");
  const p = d.records.find((r) => r.code === id);
  const account = d.accounts.find(
    (a) => a.id === Number(params.get("account")),
  );
  const [query, search] = useState("");
  const [team, byTeam] = useState(params.get("team") || "");
  const [status, byStatus] = useState(params.get("status") || "");
  const [sort, order] = useState("code");
  const [board, toggle] = useState(false);
  const [pending, setTraining] = useState<boolean>();
  const [busy, wait] = useState(false);
  const [msg, notice] = useState("");
  const [page, go] = useState(0);
  const [preview, show] = useState<Preview[]>([]);
  const [expanded, expand] = useState("");
  const changed = preview.filter(
    (r) => r.change && Object.keys(r.change.fields).length,
  );
  const [imported, setImported] = useState<string[]>([]);
  const shared = (params.get("columns") || "")
    .split(",")
    .filter((k) => Object.hasOwn(d.fields, k));
  const [cols, columns] = useState(
    shared.includes("code")
      ? shared
      : billing
        ? [
            "code",
            "name",
            "scope",
            "volume",
            ...(solo ? ["consumed", "subscription", "payment"] : []),
            "service",
            "renewal",
            "remaining",
          ]
        : solo
          ? defaults.filter((k) => k !== "team")
          : defaults,
  );
  const [stars, star] = useState(() => saved(storage + "stars"));
  const [recent] = useState(() => saved(storage + "recent"));
  const [selected, select] = useState<string[]>([]);
  const [savedViews, saveViews] = useState(() => saved(storage + "views"));
  const [filter, choose] = useState(params.get("view") || "All projects");
  const tab = params.get("tab") || (billing ? "Billing" : "Details");
  const can = (key: string) => d.editable.includes(key);
  const fields = {
    ...d.fields,
    ...(solo
      ? {
          contract_start: "Contract start",
          contract_end: "Contract end",
          consumed: "Used volume",
          subscription: "Subscription status",
          invoice: "Invoice reference",
          payment: "Payment status",
        }
      : {}),
    project_type: "Project type",
    manager_id: "Project manager",
    org_id: "Marmin organization ID",
  } as Record<string, string>;
  const link = (r: RecordData, t = billing ? "Billing" : "Details") =>
    pathname + "?id=" + r.code + "&tab=" + t;
  const project = (r: RecordData) => (
    <Link to={"/projects?id=" + r.code}>{r.name}</Link>
  );
  const customer = (n: number) =>
    d.accounts.find((a) => a.id === n)?.company_name;
  useEffect(() => {
    if (p)
      localStorage.setItem(
        storage + "recent",
        JSON.stringify(
          [p.code, ...recent.filter((x) => x !== p.code)].slice(0, 8),
        ),
      );
  }, [p, storage, recent]);
  async function run(fn: () => Promise<void>) {
    notice("");
    wait(true);
    try {
      await fn();
    } catch (e) {
      notice(message(e));
    } finally {
      wait(false);
    }
  }
  function commit(changes: Patch[]) {
    return run(async () => {
      await api.post("/projects", changes);
      refresh();
      show([]);
      select([]);
      notice("Saved");
    });
  }
  const alerts = d.records.flatMap((r) =>
    signals(r)
      .filter((s) => s !== "Live")
      .map((s) => ({ r, s })),
  );
  const home = pathname === "/dashboard" || pathname === "/reports";
  const phaseList = [
    ...new Set([...d.phases, ...d.records.map((r) => r.phase)]),
  ];
  const myTeams = new Set(
    d.records.filter((r) => r.manager_id === d.me && r.team).map((r) => r.team),
  );
  const groups = [
    "All projects",
    ...(solo ? [] : ["My projects", "My teams"]),
    "Ready for production",
    "Favorites",
    "Recent",
    "Pending EmaraTax",
    "Pending sandbox",
    "Pending training",
    "Overdue",
    "Live",
    "Renewals due",
    ...phaseList,
  ];
  const rows = d.records
    .filter(
      (r) =>
        (!team || team === r.team) &&
        (!status || r.status === status) &&
        (!account || r.account_id === account.id) &&
        (filter === "All projects" ||
          (filter === "My projects"
            ? r.manager_id === d.me
            : filter === "My teams"
              ? myTeams.has(r.team)
              : filter === "Ready for production"
                ? r.sandbox === "Yes" &&
                  (r.training || r.checklist?.training_na) &&
                  r.scope > 0 &&
                  r.onboarded === r.scope &&
                  !r.live
                : filter === "Favorites"
                  ? stars.includes(r.code)
                  : filter === "Recent"
                    ? recent.includes(r.code)
                    : filter === "Renewals due"
                      ? r.remaining != null &&
                        r.remaining <= (solo ? readPrefs(d.me).renewal : 90)
                      : signals(r).includes(filter) || filter === r.phase)) &&
        [customer(r.account_id), ...Object.keys(fields).map((k) => r[k])]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (query.trim()
          ? Number(b.code.toLowerCase() === query.trim().toLowerCase()) -
            Number(a.code.toLowerCase() === query.trim().toLowerCase())
          : 0) ||
        String(a[sort.replace(/^-/, "")] ?? "").localeCompare(
          String(b[sort.replace(/^-/, "")] ?? ""),
          undefined,
          { numeric: true },
        ) * (sort.startsWith("-") ? -1 : 1),
    );
  const metric = (title: string, count: number, view = title) => (
    <Link
      className="panel"
      key={title}
      to={"/projects?view=" + encodeURIComponent(view)}
    >
      {title}
      <strong>{count}</strong>
    </Link>
  );
  const control = (k: string, v: unknown) => {
    const value = String(v ?? "");
    if (k === "manager_id")
      return (
        <label key={k}>
          Project manager
          <select name={k} defaultValue={value}>
            <option value="">Unassigned</option>
            {d.employees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </select>
        </label>
      );
    const options =
      k === "payment"
        ? ["Pending", "Paid", "Overdue"]
        : k === "subscription"
          ? ["Active", "Pending", "Paused", "Expired", "Cancelled"]
          : k === "phase"
            ? phaseList
            : ["sandbox", "production"].includes(k)
              ? ["Yes", "No"]
              : null;
    return (
      <label key={k}>
        {fields[k]}
        {options ? (
          <select name={k} defaultValue={value} required={k === "phase"}>
            <option value="">Unspecified</option>
            {options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : (
          <input
            name={k}
            type={
              dates.includes(k) ? "date" : nums.includes(k) ? "number" : "text"
            }
            required={["name", "code", "scope", "onboarded"].includes(k)}
            min="0"
            defaultValue={value}
          />
        )}
      </label>
    );
  };
  const accountSelect = (
    <label>
      Customer account
      <select name="account_id" defaultValue={account?.id || ""} required>
        <option value="">Choose account</option>
        {d.accounts.map((a) => (
          <option value={a.id} key={a.id}>
            {a.company_name} · #{a.id}
          </option>
        ))}
      </select>
    </label>
  );
  function form(keys: string[], record?: RecordData) {
    return (
      <form
        className="fields"
        key={record?.version || 0}
        onSubmit={(e) => {
          e.preventDefault();
          const values = Object.fromEntries(new FormData(e.currentTarget));
          const patch: Patch = {};
          for (const k of keys)
            if (
              k in values &&
              k !== "code" &&
              String(record?.[k] ?? "") !== values[k]
            )
              patch[k] =
                values[k] ||
                (nums.includes(k) || dates.includes(k) || k === "manager_id"
                  ? null
                  : "");
          void commit([
            record
              ? change(record, patch)
              : {
                  code: values.code,
                  account_id: Number(values.account_id),
                  fields: patch,
                },
          ]);
        }}
      >
        {!record && accountSelect}
        {keys.map((k) =>
          (can(k) && !(k === "onboarded" && record?.entities?.length)) ||
          (!record && k === "code") ? (
            control(
              k,
              record?.[k] ??
                (k === "phase"
                  ? "Created"
                  : nums.includes(k) && !["volume", "consumed"].includes(k)
                    ? 0
                    : ""),
            )
          ) : record && k in record ? (
            <label key={k}>
              {fields[k]}
              <b>{String(record[k] ?? "—")}</b>
            </label>
          ) : null,
        )}
        {keys.some(can) && (
          <button disabled={busy}>
            {record ? "Save changes" : "Create project"}
          </button>
        )}
      </form>
    );
  }
  const banner = msg && <p role="alert">{msg}</p>;
  if (!solo && ["/tasks", "/settings"].includes(pathname))
    return <Navigate to="/dashboard" replace />;
  if (solo && !["/projects", "/billing"].includes(pathname))
    return <Personal d={d} refresh={refresh} />;
  if (home)
    return (
      <>
        <h1>
          {pathname === "/dashboard"
            ? "Operations overview"
            : "Project reports"}
        </h1>
        <div className="tools">
          <Link to="/accounts">{d.accounts.length} customer accounts</Link>
          <Link to="/projects">View projects</Link>
          <Link to="/projects?view=Ready+for+production">Readiness</Link>
        </div>
        <div className="metrics">
          {[
            "All projects",
            "Pending EmaraTax",
            "Pending training",
            "Live",
            "Overdue",
            "Renewals due",
          ].map((s) =>
            metric(
              s,
              d.records.filter(
                (r) =>
                  s === "All projects" ||
                  (s === "Renewals due"
                    ? r.remaining != null && r.remaining <= 90
                    : signals(r).includes(s)),
              ).length,
            ),
          )}
        </div>
        <div className="split">
          <section className="panel">
            <h2>Implementation progress</h2>
            {phaseList.map((s) => {
              const n = d.records.filter((r) => r.phase === s).length;
              return (
                <Link
                  className="bar"
                  key={s}
                  to={"/projects?view=" + encodeURIComponent(s)}
                >
                  {s}
                  <progress value={n} max={d.records.length || 1} />
                  {n}
                </Link>
              );
            })}
            <p>
              {d.records.reduce((n, r) => n + r.onboarded, 0)} of{" "}
              {d.records.reduce((n, r) => n + r.scope, 0)} scoped entities
              onboarded
            </p>
          </section>
          <section className="panel">
            <WorkAlerts />
            <h2>Assigned to me</h2>
            {d.records
              .filter((r) => r.manager_id === d.me)
              .map((r) => (
                <p key={r.code}>
                  {project(r)} · {r.phase}
                </p>
              ))}
            <h2>Open tasks</h2>
            {d.records.flatMap((r) =>
              r.tasks
                .filter((t) => !t.done)
                .map((t, i) => (
                  <p key={r.code + i}>
                    {project(r)} · {t.title}
                  </p>
                )),
            )}
            <h2 id="alerts">Alerts · {alerts.length}</h2>
            {alerts.map(({ r, s }) => (
              <p key={r.code + s}>
                {project(r)} · {s}
              </p>
            ))}
          </section>
          <section className="panel">
            <h2>Recent activity</h2>
            {d.records
              .flatMap((r) => r.history.map((h) => ({ ...h, r })))
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 10)
              .map((h, i) => (
                <p key={i}>
                  {project(h.r)} · {h.action || h.note} · {h.by}
                </p>
              ))}
          </section>
          <section className="panel">
            <h2>Recently viewed</h2>
            {recent.map((c) => {
              const r = d.records.find((x) => x.code === c);
              return r ? <p key={c}>{project(r)}</p> : null;
            })}
          </section>
        </div>
      </>
    );
  if (params.has("account") && !account) return <p>Account unavailable.</p>;
  if (id && !p) return <p>Project unavailable.</p>;
  if (p) {
    const linked = d.accounts.find(a=>a.id===p.account_id);
    const eligible = linked?.uae ?? ["uae","ae","united arab emirates","u.a.e."].includes(linked?.country.trim().toLowerCase()||"");
    const entities = p.entities ?? [];
    const entityForm = (item?: Entity, index = -1) => (
      <details open={solo && !item && !entities.length} key={index + "-" + p.version}>
        <summary>
          {item ? item.name + " · " + item.state : "Add entity"}
        </summary>
        <form
          className="fields"
          onSubmit={(e) => {
            e.preventDefault();
            const entity = Object.fromEntries(new FormData(e.currentTarget));
            if(entity.trn && !String(entity.trn).startsWith(String(entity.tin))){notice("VAT TRN must start with the 10-digit TIN. Verify both numbers or leave optional VAT TRN blank.");return;}
            if(/^null$/i.test(String(entity.peppol).trim())) entity.peppol="";
            const next = [...entities];
            next[index < 0 ? next.length : index] = {
              ...(entity as Entity),
              trn: String(entity.trn) || null,
              tax_email: String(entity.tax_email) || null,
            };
            void commit([change(p, { entities: next })]);
          }}
        >
          {Object.entries({
            name: "Entity name",
            tin: "TIN · 10 digits",
            trn: "VAT TRN · 15 digits (optional)",
            emirate: "Emirate",
            registered_email: "Generic customer email",
            tax_email: "Taxpayer registered email (optional)",
            peppol: "Peppol ID",
            bp_id: "Business profile ID",
          }).map(([k, title]) => (
            <label key={k}>
              {title}
              {k==="emirate"?<select name={k} required defaultValue={item?.[k]||""}><option value="">Choose emirate</option>{item?.emirate&&!emirates.includes(item.emirate)&&<option disabled value={item.emirate}>{item.emirate} · review</option>}{emirates.map(e=><option key={e}>{e}</option>)}</select>:<input
                name={k}
                type={k.endsWith("email") ? "email" : "text"}
                pattern={
                  k === "tin"
                    ? "[0-9]{10}"
                    : k === "trn"
                      ? "[0-9]{15}"
                      : undefined
                }
                defaultValue={item?.[k] || ""}
                required={!["trn", "peppol", "bp_id", "tax_email"].includes(k)}
              />}
            </label>
          ))}
          <label>
            Recorded status
            <select name="state" defaultValue={item?.state || d.states[0]}>
              {d.states.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button disabled={busy}>Save entity</button>
        </form>
      </details>
    );
    return (
      <>
        <div className="panel">
          <Link to={"/projects?account=" + p.account_id}>
            {customer(p.account_id)}
          </Link>
          <h1>
            {p.name}{" "}
            <button
              aria-label="Favorite"
              onClick={() => {
                const next = stars.includes(id!)
                  ? stars.filter((x) => x !== id)
                  : [...stars, p.code];
                star(next);
                localStorage.setItem(storage + "stars", JSON.stringify(next));
              }}
            >
              {stars.includes(p.code) ? "★" : "☆"}
            </button>
          </h1>
          <div className="tools">
            {cases && (
              <Link
                to={"/support?account=" + p.account_id + "&project=" + p.code}
              >
                {solo ? "Support tickets" : "Project cases"}
              </Link>
            )}
            {!solo && onboarding && (
              <Link
                to={
                  "/onboarding?account=" + p.account_id + "&project=" + p.code
                }
              >
                Onboarding work
              </Link>
            )}
          </div>
          <p>
            {p.code} · {!solo && (p.team || "Unassigned") + " · "} {p.status} ·{" "}
            {p.onboarded}/{p.scope} entities
          </p>
          <div className="path">
            {phaseList.map((s) => (
              <span className={s === p.phase ? "current" : ""} key={s}>
                {s}
              </span>
            ))}
          </div>
          <div className="tools">
            {(solo ? [tabs[0], "Onboarding", ...tabs.slice(1)] : tabs)
              .filter(
                (t) =>
                  (t !== "EmaraTax" || p.entities) &&
                  (t !== "Billing" || "volume" in p),
              )
              .map((t) => (
                <Link
                  className={tab === t ? "current" : ""}
                  key={t}
                  to={link(p, t)}
                >
                  {t}
                </Link>
              ))}
          </div>
        </div>
        {banner}
        <section className="panel">
          {tab === "Details" &&
            form(
              [
                "name",
                "project_type",
                ...(solo ? [] : ["manager_id"]),
                "phase",
                "status",
                "team",
                "integration",
                "channel",
                "bd",
                "size",
                "industry",
                "contact",
                "phone",
                "functional",
                "erp",
                "handler",
                "estimated",
              ],
              p,
            )}
          {tab === "EmaraTax" && can("entities") && (
            <>
              <p>
                Track the taxpayer’s ASP selection in EmaraTax, profile claim
                and confirmed status. Verify the registered address separately.
                Never store passwords or OTPs. No submissions are sent.{" "}
                <a href="https://docs.ae.marmin.ai/docs">
                  Marmin documentation
                </a>
              </p>
              <p>
                {solo && (
                  <strong>
                    {Math.max(0, p.scope - p.onboarded)} pending ·{" "}
                    {p.scope ? Math.round((p.onboarded * 100) / p.scope) : 0}%
                    complete ·{" "}
                  </strong>
                )}
                {String(p.unmatched || 0)} reported completions awaiting
                individual entity details
              </p>
              {form(["project_type", "org_id"], p)}
              {solo && <section aria-label="Entity identifiers">
                <h3>Entity identifiers</h3>
                {entities.length ? <div className="gridbox"><table>
                 <thead><tr><th>Entity</th><th>TIN</th><th>VAT TRN</th><th>Peppol ID</th><th>Recorded status</th></tr></thead>
                 <tbody>{entities.map(e=><tr key={e.tin}><td>{e.name}</td><td>{e.tin}</td><td>{e.trn||"Not recorded"}</td><td>{e.peppol||"Not recorded"}</td><td>{e.state}</td></tr>)}</tbody>
                </table></div>:<p>No identifiers recorded. The Excel tracker supplies totals only. Enter each entity’s TIN, VAT TRN and Peppol ID below when available.</p>}
              </section>}
              {!eligible ? <div role="alert">
                <strong>Entity entry unavailable · {linked?.company_name} · Country: {linked?.country||"Not set"}</strong>
                <p>EmaraTax requires a UAE customer. Check that this is the right account. If its country is incorrect, edit the customer, save the correct country and reload this project.</p>
                {solo&&linked&&<><p>{isEmirate(linked.country)?linked.country+" is an emirate. Select UAE for the country.":""}</p><button disabled={busy} onClick={()=>{if(window.confirm("Change country from "+linked.country+" to UAE for "+linked.company_name+" and all its projects?"))void run(async()=>{await api.patch("/accounts/"+linked.id,{country:"UAE"});refresh();notice("Country updated to UAE")})}}>Correct country to UAE</button>{" "}</>}
                <Link to={"/accounts?search="+encodeURIComponent(linked?.company_name||"")} target="_blank" rel="noopener noreferrer">Review customer in a new tab</Link>
              </div> : <><p>{linked?.company_name} · {linked?.country} · Enter the emirate name, not an Emirates ID. Leave unavailable optional fields blank.</p>{entities.map(entityForm)}{entityForm()}</>}
            </>
          )}
          {tab === "Training" && (
            <label>
              <input
                type="checkbox"
                checked={pending ?? p.training}
                disabled={busy || !can("training")}
                onChange={async (e) => {
                  const training = e.target.checked;
                  setTraining(training);
                  await commit([change(p, { training })]);
                  setTraining(undefined);
                }}
              />{" "}
              Training completed
            </label>
          )}
          {tab === "Production" && (
            <>
              <p>
                Internal access records only. Sandbox access and production
                provisioning are separate.
              </p>
              {form(["sandbox", "production", "live"], p)}
              <p>{signals(p).join(" · ")}</p>
            </>
          )}
          {solo && tab !== "Onboarding" && <Progress p={p} />}
          {solo && tab === "Onboarding" && <Onboard p={p} refresh={refresh} />}
          {solo && tab === "Billing" && <Contract p={p} />}
          {solo && tab === "Tasks" && (
            <Tasks
              d={d}
              refresh={refresh}
              project={p.code}
              account={p.account_id}
            />
          )}
          {tab === "Billing" &&
            form(
              [
                "scope",
                "onboarded",
                "volume",
                "service",
                "renewal",
                "remaining",
                ...(solo
                  ? [
                      "contract_start",
                      "contract_end",
                      "consumed",
                      "subscription",
                      "invoice",
                      "payment",
                    ]
                  : []),
              ],
              p,
            )}
          {tab === "Tasks" && (
            <>
              {p.tasks.map((t, i) => (
                <p key={i}>
                  <input
                    type="checkbox"
                    checked={t.done}
                    disabled={busy || t.done || !d.editable.length}
                    onChange={() =>
                      void commit([{ ...change(p, {}), done: i }])
                    }
                  />{" "}
                  {t.title}
                </p>
              ))}
            </>
          )}
          {["Tasks", "Activity"].includes(tab) && !!d.editable.length && (
            <form
              key={p.version}
              onSubmit={(e) => {
                e.preventDefault();
                void commit([
                  {
                    ...change(p, {}),
                    ...Object.fromEntries(new FormData(e.currentTarget)),
                  },
                ]);
              }}
            >
              <input
                required
                placeholder="No sensitive information"
                name={tab === "Tasks" ? "task" : "note"}
              />
              <button disabled={busy}>
                {tab === "Tasks" ? "Add task" : "Log activity"}
              </button>
            </form>
          )}
          {tab === "Activity" &&
            p.history.map((h, i) => (
              <p key={i}>
                {new Date(h.at).toLocaleString()} · {h.by} · {h.action} {h.note}
              </p>
            ))}
        </section>
      </>
    );
  }

  return (
    <>
      <h1>
        {account
          ? account.company_name
          : billing
            ? "Contracts & renewals"
            : "Projects"}
      </h1>
      {account && solo && <CustomerSummary d={d} id={account.id} />}
      {account && <Profile id={account.id} />}
      {account && (
        <section className="panel">
          {account.country} · {account.status} · {rows.length} projects
          <div className="tools">
            {role !== "Management" && (
              <Link to={"/operations?customer=" + account.id}>
                Shared email
              </Link>
            )}
            {cases && <Link to={"/support?account=" + account.id}>Cases</Link>}
            {!solo && onboarding && (
              <Link to={"/onboarding?account=" + account.id}>Onboarding</Link>
            )}
          </div>
        </section>
      )}
      {banner}
      {d.manage && !billing && (
        <section className="panel">
          <details>
            <summary>New project</summary>
            {form(["code", "name", "scope", "project_type", "phase"])}
          </details>
          <details open={params.has("import")}>
            <summary>Import Excel</summary>
            <p>
              {solo
                ? "Match existing projects by ID. For new rows choose a customer below or in preview."
                : "Select one customer for this workbook."}{" "}
              Blank cells preserve existing values. Days remaining is calculated
              from renewal. Use test data locally.
            </p>
            <form
              onChange={() => show([])}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                show([]);
                setImported([]);
                void run(async () =>
                  show(
                    (
                      await api.post(
                        "/projects/preview" +
                          (data.get("account_id")
                            ? "?account_id=" + data.get("account_id")
                            : ""),
                        data,
                      )
                    ).data,
                  ),
                );
              }}
            >
              {solo && !account ? (
                <label>
                  Customer account
                  <select disabled={busy} name="account_id" defaultValue="">
                    <option value="">
                      Match by Project ID · multiple customers
                    </option>
                    {d.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company_name} · #{a.id}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                accountSelect
              )}
              <input
                disabled={busy}
                type="file"
                name="file"
                accept=".xlsx"
                required
              />
              <button disabled={busy}>Preview</button>
            </form>
            {!!preview.length && (
              <p role="status">
                {preview.length} rows · {changed.length} changes ·{" "}
                {preview.filter((r) => r.error).length} errors ·{" "}
                {changed.filter((r) => !r.change?.account_id).length} need a
                customer
              </p>
            )}
            {preview.map((r) =>
              r.error ? (
                <p role="alert" key={r.row}>
                  Row {r.row} · {r.error}
                </p>
              ) : (
                <div key={r.row} className="trackerPreview">
                  <strong>{r.name}</strong> ·{" "}
                  {r.change?.version ? (
                    customer(r.change.account_id!)
                  ) : (
                    <label>
                      Customer for row {r.row}{" "}
                      <select
                        disabled={busy}
                        value={r.change?.account_id || ""}
                        onChange={(e) =>
                          show(
                            preview.map((x) =>
                              x === r
                                ? {
                                    ...x,
                                    change: {
                                      ...x.change!,
                                      account_id:
                                        Number(e.target.value) || null,
                                    },
                                  }
                                : x,
                            ),
                          )
                        }
                      >
                        <option value="">Choose customer</option>
                        {d.accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.company_name} · #{a.id}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {r.change?.account_id&&d.accounts.find(a=>a.id===r.change?.account_id)?.uae===false&&<p>Check customer country before EmaraTax entry. Only UAE customers are eligible. <Link to={"/accounts?search="+encodeURIComponent(customer(r.change.account_id)||"")} target="_blank" rel="noopener noreferrer">Review country</Link></p>}
                  {r.warnings?.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                  <details>
                    <summary>
                      Row {r.row} ·{" "}
                      {r.error ||
                        (r.change?.version
                          ? Object.keys(r.change.fields).length
                            ? "Update "
                            : "Unchanged "
                          : "Create ") + r.change?.code}
                    </summary>
                    {Object.entries(r.change?.fields ?? {}).map(([k, v]) => (
                      <p key={k}>
                        {fields[k]} · {String(v)}
                      </p>
                    ))}
                  </details>
                </div>
              ),
            )}
            {!!preview.length && (
              <button
                disabled={
                  busy ||
                  !changed.length ||
                  preview.some((r) => r.error || !r.change?.account_id)
                }
                onClick={() =>
                  void run(async () => {
                    await api.post(
                      "/projects",
                      changed.map((r) => r.change),
                    );
                    setImported(changed.map((r) => r.change!.code));
                    show([]);
                    refresh();
                    notice("Workbook applied");
                  })
                }
              >
                Apply workbook
              </button>
            )}
          </details>
          {!!imported.length && (
            <div className="tools">
              Saved {imported.length} projects{" "}
              {imported.slice(0, 8).map((code) => (
                <Link key={code} to={"/projects?id=" + code}>
                  {code}
                </Link>
              ))}
            </div>
          )}
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  (await api.get("/projects/export", { responseType: "blob" }))
                    .data,
                );
                a.download = "projects.xlsx";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              })
            }
          >
            Export all projects
          </button>
        </section>
      )}
      <section className="panel">
        <div className="tools">
          <select
            aria-label="View"
            value={filter}
            onChange={(e) => {
              choose(e.target.value);
              go(0);
            }}
          >
            {groups.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Team filter"
            value={team}
            onChange={(e) => {
              byTeam(e.target.value);
              go(0);
            }}
          >
            <option value="">All teams</option>
            {[...new Set(d.records.map((r) => r.team))]
              .filter(Boolean)
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </select>
          <select
            aria-label="Status filter"
            value={status}
            onChange={(e) => {
              byStatus(e.target.value);
              go(0);
            }}
          >
            <option value="">All statuses</option>
            {[...new Set(d.records.map((r) => r.status))]
              .filter(Boolean)
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </select>
          <input
            placeholder="Find project"
            value={query}
            onChange={(e) => {
              go(0);
              search(e.target.value);
            }}
          />
          {solo && (
            <button
              onClick={() => {
                toggle(false);
                columns(Object.keys(d.fields));
                go(0);
              }}
            >
              All 25 columns
            </button>
          )}
          {solo && (
            <button
              onClick={() => {
                toggle(false);
                columns(defaults.filter((k) => k !== "team"));
                go(0);
              }}
            >
              Compact view
            </button>
          )}
          <button onClick={() => toggle(!board)}>
            {board ? "Table" : "Board"}
          </button>
          <button
            onClick={() => {
              const next = [
                ...new Set([
                  ...savedViews,
                  JSON.stringify({ filter, cols, team, status, sort }),
                ]),
              ];
              saveViews(next);
              localStorage.setItem(storage + "views", JSON.stringify(next));
            }}
          >
            Save view
          </button>
          <Link
            to={
              pathname +
              "?" +
              new URLSearchParams({
                view: filter,
                team,
                status,
                columns: cols.join(","),
              })
            }
          >
            Shareable view link
          </Link>
          {savedViews.map((v, i) => (
            <button
              key={i}
              onClick={() => {
                const x = JSON.parse(v);
                columns(x.cols);
                choose(x.filter);
                byTeam(x.team || "");
                byStatus(x.status || "");
                order(x.sort || "code");
                go(0);
              }}
            >
              {JSON.parse(v).filter} · {i + 1}
            </button>
          ))}
          {account && <button onClick={() => set({})}>All accounts</button>}
          <span>
            {rows.length} {rows.length === 1 ? "record" : "records"}
          </span>
        </div>
        <details>
          <summary>Columns</summary>
          {Object.entries(fields).map(([k, title]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={cols.includes(k)}
                disabled={k === "code"}
                onChange={() =>
                  columns(
                    cols.includes(k)
                      ? cols.filter((c) => c !== k)
                      : [...cols, k],
                  )
                }
              />{" "}
              {title}{" "}
            </label>
          ))}
        </details>
        {selected.length > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const values = Object.fromEntries(new FormData(e.currentTarget));
              void commit(
                d.records
                  .filter((r) => selected.includes(r.code))
                  .map((r) => change(r, values)),
              );
            }}
          >
            {solo ? (
              <input placeholder="Status" name="status" required />
            ) : (
              <input placeholder="Team allocated" name="team" required />
            )}
            <button disabled={busy}>
              {solo ? "Update" : "Assign"} {selected.length} projects
            </button>
          </form>
        )}
        {!rows.length && (
          <p>
            No matching projects. Check the account and filters, or create a
            project.
          </p>
        )}
        {board ? (
          <div className="board">
            {phaseList.map((s) => (
              <div
                key={s}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const r = rows.find(
                    (x) => x.code === e.dataTransfer.getData("text/plain"),
                  );
                  if (r && can("phase")) void commit([change(r, { phase: s })]);
                }}
              >
                <h3>{s}</h3>
                {rows
                  .filter((r) => r.phase === s)
                  .map((r) => (
                    <div
                      className="panel"
                      key={r.code}
                      draggable={can("phase")}
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/plain", r.code)
                      }
                    >
                      {project(r)}
                      <p>{r.team}</p>
                      {r.status}
                    </div>
                  ))}
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="gridbox">
              <table>
                <thead>
                  <tr>
                    <th></th>
                    {cols.map((k) => (
                      <th
                        key={k}
                        onClick={() => order(sort === k ? "-" + k : k)}
                      >
                        {fields[k]} ↕
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * 25, page * 25 + 25).map((r) => (
                    <Fragment key={r.code + "-" + r.version}>
                      <tr>
                        <td>
                          {solo && (
                            <button
                              aria-expanded={expanded === r.code}
                              aria-label={"View tracker " + r.code}
                              onClick={() =>
                                expand(expanded === r.code ? "" : r.code)
                              }
                            >
                              View
                            </button>
                          )}
                          {can("team") && (
                            <input
                              type="checkbox"
                              aria-label={"Select " + r.code}
                              checked={selected.includes(r.code)}
                              onChange={() =>
                                select(
                                  selected.includes(r.code)
                                    ? selected.filter((c) => c !== r.code)
                                    : [...selected, r.code],
                                )
                              }
                            />
                          )}
                        </td>
                        {cols.map((k) => (
                          <td key={k}>
                            {["code", "name"].includes(k) ? (
                              <Link to={link(r)}>{String(r[k])}</Link>
                            ) : ["team", "status"].includes(k) && can(k) ? (
                              <input
                                aria-label={k}
                                defaultValue={String(r[k])}
                                onBlur={(e) => {
                                  if (e.target.value !== r[k])
                                    void commit([
                                      change(r, { [k]: e.target.value }),
                                    ]);
                                }}
                              />
                            ) : (
                              String(r[k] ?? "—")
                            )}
                          </td>
                        ))}
                      </tr>
                      {expanded === r.code && (
                        <tr>
                          <td colSpan={cols.length + 1}>
                            <section className="trackerCard">
                              <div className="tools">
                                <b>
                                  {customer(r.account_id)} · {r.name}
                                </b>
                                {[
                                  "Onboarding",
                                  "EmaraTax",
                                  "Billing",
                                  "Tasks",
                                  "Activity",
                                ].map((t) => (
                                  <Link key={t} to={link(r, t)}>
                                    {t}
                                  </Link>
                                ))}
                                <Link
                                  to={
                                    "/support?project=" +
                                    r.code +
                                    "&account=" +
                                    r.account_id
                                  }
                                >
                                  Support
                                </Link>
                              </div>
                              <dl>
                                {Object.entries(d.fields).map(([k, label]) => (
                                  <div key={k}>
                                    <dt>{label}</dt>
                                    <dd>{String(r[k] ?? "") || "—"}</dd>
                                  </div>
                                ))}
                              </dl>
                            </section>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="tools">
              <button disabled={!page} onClick={() => go(page - 1)}>
                Previous
              </button>
              {page + 1}
              <button
                disabled={(page + 1) * 25 >= rows.length}
                onClick={() => go(page + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function WorkAlerts() {
  const { data } = useData<{
    notices: { category: string; summary: string }[];
  }>("/alerts", 60000);
  return (
    <>
      <h2>Work queue</h2>
      {data?.notices.map((n, i) => (
        <p key={i}>
          {n.category} · {n.summary}
        </p>
      ))}
    </>
  );
}

function Profile({ id }: { id: number }) {
  const solo = useAuth().user?.single_admin;
  const root = "/projects/accounts/" + id;
  const { data, error, refresh } = useData<{
    owner: string;
    industry: string;
    erp: string;
    editor: boolean;
    contacts: { id: number; name: string; email: string; phone: string }[];
    work: {
      id: number;
      kind: string;
      title: string;
      status: string;
      project_code: string;
    }[];
  }>(root);
  const [msg, notice] = useState("");
  return (
    <div className="split">
      <section className="panel">
        <h2>Account details</h2>
        {error || msg}
        {!solo && <p>Owner · {data?.owner}</p>}
        <p>
          {data?.industry} · {data?.erp}
        </p>
        {data?.contacts.map((c) => (
          <p key={c.id}>
            {c.name} · {c.email} {c.phone}
          </p>
        ))}
        {data?.editor && (
          <details>
            <summary>Add contact</summary>
            <form
              className="fields"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                try {
                  await api.post(
                    root + "/contacts",
                    Object.fromEntries(new FormData(f)),
                  );
                  f.reset();
                  notice("");
                  refresh();
                } catch (err) {
                  notice(message(err));
                }
              }}
            >
              <input required placeholder="Contact name" name="name" />
              <input required type="email" placeholder="Email" name="email" />
              <input placeholder="Phone" name="phone" />
              <button>Save contact</button>
            </form>
          </details>
        )}
      </section>
      <section className="panel">
        <h2>Related work</h2>
        {data?.work.map((w) => (
          <p key={w.id}>
            <Link
              to={"/" + w.kind + (solo ? "?item=" + w.id : "?account=" + id)}
            >
              {w.title}
            </Link>{" "}
            · {w.project_code} · {w.status}
          </p>
        ))}
      </section>
    </div>
  );
}
