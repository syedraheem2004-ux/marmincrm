import { Link, NavLink } from "react-router-dom";
import type { Alert } from "../pages/MyWork";
import { useState, useEffect } from "react";
import { useAuth } from "../context/useAuth";
import { useData } from "../services/workspace";
import type { Workspace } from "../pages/Desk";

export default function Sidebar({ workspace }: { workspace?: Workspace }) {
  const { user, logout } = useAuth();
  const [q, set] = useState("");
  const { data } = useData<Workspace>("/projects");
  const d = workspace ?? data;
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  const role = user?.role || "";
  const trainer = role.includes("Train");
  const inbox = useData<Alert[]>(
    user?.single_admin ? "" : "/team/inbox",
    30000,
  );
  const unread = inbox.data?.filter((n) => !n.seen).length;
  useEffect(() => {
    const reload = inbox.refresh;
    window.addEventListener("inbox-read", reload);
    return () => window.removeEventListener("inbox-read", reload);
  }, [inbox.refresh]);
  const menus = user?.single_admin
    ? {
        dashboard: "Dashboard",
        accounts: "Customers",
        projects: "Projects",
        tasks: "Tasks & follow-ups",
        support: "Support tickets",
        billing: "Billing",
        operations: "Communications",
        reports: "Reports",
        settings: "Settings",
      }
    : {
        dashboard: "Home",
        ...(!trainer && {
          "my-work": unread ? "My Work (" + unread + ")" : "My Work",
        }),
        ...(!trainer && { accounts: "Accounts" }),
        projects: "Projects",
        ...([
          "Super Admin",
          "Implementation Engineer",
          "Account Manager",
          "Management",
        ].includes(role) && { onboarding: "Onboarding" }),
        ...([
          "Super Admin",
          "Sales Manager",
          "Account Manager",
          "Management",
        ].includes(role) && { billing: "Billing" }),
        ...([
          "Super Admin",
          "Support Engineer",
          "Account Manager",
          "Management",
        ].includes(role) && { support: "Cases" }),
        ...(role !== "Management" && { operations: "Shared email" }),
        reports: "Reports",
        ...(role === "Super Admin" && { administration: "Administration" }),
      };
  return (
    <div className="mast">
      <div className="brand">
        <Link to="/dashboard">
          <b>M</b> Marmin Connect
        </Link>
        <div className="lookup">
          <input
            aria-label="Global search"
            placeholder="Search accounts and projects"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          {q && (
            <div onClick={() => set("")}>
              {d?.accounts
                .filter((a) => match(a.company_name))
                .slice(0, 6)
                .map((a) => (
                  <Link key={a.id} to={"/projects?account=" + a.id}>
                    Account · {a.company_name}
                  </Link>
                ))}
              {d?.records
                .filter(
                  (p) =>
                    match(p.code + " " + p.name) ||
                    (user?.single_admin &&
                      Object.keys(d.fields).some((k) =>
                        match(String(p[k] ?? "")),
                      )) ||
                    (user?.single_admin &&
                      p.entities?.some((e) =>
                        [e.tin, e.trn, e.peppol].some((v) => v && match(v)),
                      )),
                )
                .slice(0, 6)
                .map((p) => (
                  <Link key={p.code} to={"/projects?id=" + p.code}>
                    {p.code} · {p.name}
                  </Link>
                ))}
            </div>
          )}
        </div>
        <Link to="/dashboard#alerts">Alerts</Link>
        <span>{user?.full_name}</span>
        <button onClick={logout}>Sign out</button>
      </div>
      <nav>
        {Object.entries(menus).map(([path, title]) => (
          <NavLink key={path} to={"/" + path}>
            {title}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
