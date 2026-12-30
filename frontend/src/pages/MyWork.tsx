import { useState } from "react";
import { Link } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import { api, dateTime, useData } from "../services/workspace";

export type Alert = {
  id: number;
  message: string;
  created: string;
  link: string;
  seen: boolean;
};
interface Work {
  projects: { code: string; name: string; phase: string }[];
  items: {
    id: number;
    title: string;
    kind: string;
    deadline?: string;
    status: string;
    project_code?: string;
  }[];
  workload: {
    id: number;
    full_name: string;
    department: string;
    active: number;
    overdue: number;
  }[];
}
export default function MyWork() {
  const { data, error } = useData<Work>("/team/work", 30000);
  const [failure, setFailure] = useState(false);
  const inbox = useData<Alert[]>("/team/inbox", 30000);
  return (
    <div className="crm-layout">
      <Sidebar />
      <main className="crm-main operations">
        <h1>My Work</h1>
        {(error || inbox.error) && <p role="alert">{error || inbox.error}</p>}
        <article>
          <h2>Notifications</h2>
          {failure && (
            <p role="alert">Could not update notification. Try again.</p>
          )}
          {inbox.data?.length === 0 && <p>No notifications yet.</p>}
          {inbox.data?.map((n) => (
            <section key={n.id}>
              <small>
                {dateTime(n.created)} · {n.seen ? "Read" : "New"}
              </small>
              <p>
                <Link to={n.link}>{n.message}</Link>
              </p>
              {!n.seen && (
                <button
                  onClick={async () => {
                    setFailure(false);
                    try {
                      await api.post("/team/read/" + n.id);
                      inbox.refresh();
                      window.dispatchEvent(new Event("inbox-read"));
                    } catch {
                      setFailure(true);
                    }
                  }}
                >
                  Mark as read
                </button>
              )}
            </section>
          ))}
        </article>
        {data && (
          <>
            <article>
              <h2>My projects · {data.projects.length}</h2>
              {data.projects.map((p) => (
                <p key={p.code}>
                  <Link to={"/projects?id=" + encodeURIComponent(p.code)}>
                    {p.code} · {p.name}
                  </Link>{" "}
                  · {p.phase}
                </p>
              ))}
            </article>
            <article>
              <h2>Onboarding and cases · {data.items.length}</h2>
              {data.items.map((w) => (
                <section key={w.id}>
                  <Link to={"/" + w.kind + "?item=" + w.id}>
                    {w.kind === "support" ? "Case" : "Onboarding"} #{w.id} ·{" "}
                    {w.title}
                  </Link>
                  <p>
                    {w.project_code} · {w.status} · Due {dateTime(w.deadline)}
                  </p>
                </section>
              ))}
            </article>
            {!!data.workload.length && (
              <article>
                <h2>Engineer workload</h2>
                <p>
                  Active onboarding and support assignments, excluding resolved
                  work.
                </p>
                {data.workload.map((w) => (
                  <section key={w.id}>
                    <strong>
                      {w.full_name} #{w.id}
                    </strong>{" "}
                    · {w.department}
                    <p>
                      {w.active} active · {w.overdue} overdue
                    </p>
                  </section>
                ))}
              </article>
            )}
          </>
        )}
      </main>
    </div>
  );
}
