import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ShieldCheck,
  Mail,
  GraduationCap,
  Radio,
  Receipt,
  Activity,
  ChartNoAxesCombined,
} from "lucide-react";
import { useAuth } from "../context/useAuth";
import Sidebar from "../components/Sidebar";
import { useData, dateTime } from "../services/workspace";
import { Tax, Mailbox } from "./Mailbox";
import Training from "./Training";
import Revenue from "./Revenue";
import type { View } from "../types/hub";
import "./Hub.css";

const sections = [
  ["tax", "EmaraTax", ShieldCheck],
  ["mail", "Shared email", Mail],
  ["training", "Training", GraduationCap],
  ["production", "Production", Radio],
  ["billing", "Billing", Receipt],
  ["signals", "Signals", Activity],
  ["reports", "Reports", ChartNoAxesCombined],
] as const;

function Section({ area, id, roles }: { area: string; id: number; roles: string[] }) {
  const root = "/ops/" + id;
  const { user } = useAuth();
  const { data, error, refresh } = useData<View>(
    root + "/view/" + area,
    area === "mail" ? 30000 : 0,
  );
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading workspace…"}</p>;
  const props = { data, root, refresh, role: user?.role ?? "", edit: user?.role !== "Management" };
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {area === "tax" ? (
        <Tax {...props} />
      ) : area === "mail" ? (
        <Mailbox roles={roles} {...props} />
      ) : area === "training" ? (
        <Training {...props} />
      ) : (
        <Revenue area={area} {...props} />
      )}
      {!!data.history?.length && (
        <details>
          <summary>Activity history · {data.history.length}</summary>
          {data.history.map((e) => (
            <p key={e.id}>
              <b>{e.action}</b> · {e.detail}
              <br />
              <small>
                {dateTime(e.created_at)} · {e.actor ? "Employee #" + e.actor : "System / learner"}
              </small>
            </p>
          ))}
        </details>
      )}
    </>
  );
}
export default function Hub() {
  const { data, error } = useData<{
    accounts: { id: number; company_name: string; country: string }[];
    areas: string[];
    roles: string[];
  }>("/ops/directory");
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const accounts = data?.accounts ?? [];
  const customer = accounts.find((a) => a.id === Number(params.get("customer"))) ?? accounts[0];
  const tabs = sections.filter(([id]) => data?.areas.includes(id));
  const current = tabs.find(([id]) => id === params.get("tab")) ?? tabs[0];
  return (
    <div className="crm-layout">
      <Sidebar />
      <main className="crm-main operations hub">
        <header>
          <small>MARMIN CONNECT / OPERATIONS</small>
          <h1>Customer operations</h1>
          <p>
            Local simulation · No government submissions, external email, payment collection or
            production changes.
          </p>
        </header>
        {error && <p role="alert">{error}</p>}
        {data && !customer && (
          <p>No customers assigned. Ask your manager to assign an account or training session.</p>
        )}
        {customer && current && (
          <>
            <div className="hub-row">
              <label>
                Find account
                <input
                  type="search"
                  value={query}
                  placeholder="Company name"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label>
                Customer
                <select
                  aria-label="Customer"
                  value={customer.id}
                  onChange={(e) => {
                    setParams({ tab: current[0], customer: e.target.value });
                    setQuery("");
                  }}
                >
                  {accounts
                    .filter(
                      (a) =>
                        a.id === customer.id ||
                        a.company_name.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.company_name} · {a.country} #{a.id}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <nav className="hub-tabs">
              {tabs.map(([id, title, Icon]) => (
                <button
                  key={id}
                  aria-pressed={id === current[0]}
                  onClick={() => setParams({ tab: id, customer: String(customer.id) })}
                >
                  <Icon size={16} />
                  {title}
                </button>
              ))}
            </nav>
            <Section
              key={customer.id + current[0]}
              roles={data?.roles ?? []}
              id={customer.id}
              area={current[0]}
            />
          </>
        )}
      </main>
    </div>
  );
}
