import { useState } from "react";
import { api, dateTime, message } from "../services/workspace";
import type { Attachment } from "../types/hub";
import Action from "../components/Action";
import { Download } from "../components/HubFiles";
type Portal = {
  name: string;
  program: string;
  material: string;
  topics: string[];
  files: Attachment[];
  starts_at: string;
  location: string;
  attendance: string;
  delivered: boolean;
  minutes: number;
  limit: number;
  pass_mark: number;
  certificate: string;
  passed_at: string;
  rating: number;
  scores: number[];
  deadline: string;
  questions: { prompt: string; choices: string[] }[];
};
export default function Learner() {
  const [token] = useState(() => location.hash.slice(1));
  const [page, setPage] = useState<Portal>();
  const [error, setError] = useState("");
  const headers = { "X-Learner": token };
  async function load() {
    try {
      const r = await api.get<Portal>("/ops/portal", { headers });
      setPage(r.data);
      setError("");
      history.replaceState(null, "", location.pathname);
    } catch (e) {
      setPage(undefined);
      setError(message(e));
    }
  }
  async function send(data: object) {
    await api.post("/ops/portal", data, { headers });
    await load();
  }
  return (
    <main className="operations hub hub-portal">
      <header>
        <small>MARMIN CONNECT / LEARNING</small>
        <h1>Participant portal</h1>
      </header>
      {error && <p role="alert">{error}</p>}
      {!page ? (
        <>
          <p>Use your private invitation. Reopen the original link if you reload this page.</p>
          <button onClick={load} disabled={!token}>
            Open my training
          </button>
        </>
      ) : (
        <>
          <h2>
            {page.program} · {page.name}
          </h2>
          <p>
            {dateTime(page.starts_at)} · {page.location} · {page.attendance}
          </p>
          <article>
            <h2>Learning materials</h2>
            <p>{page.material}</p>
            {page.topics.map((t) => (
              <p key={t}>{t}</p>
            ))}
            {page.files.map((f) => (
              <Download key={f.id} path="/ops/portal/files" file={f} token={token} />
            ))}
          </article>
          {page.delivered && page.attendance === "Present" ? (
            <>
              <p>
                Pass mark {page.pass_mark}% · {page.minutes} minutes · {page.scores.length}/
                {page.limit} attempts
              </p>
              <p>Scores · {page.scores.join(", ") || "No attempts yet"}</p>
              {page.certificate ? (
                <>
                  <div className="hub-print">
                    <small>MARMIN CONNECT / INTERNAL TRAINING</small>
                    <h2>Certificate of completion</h2>
                    <h3>{page.name}</h3>
                    <p>
                      {page.program} · {page.scores[0]}%
                    </p>
                    <p>
                      {page.certificate} · {dateTime(page.passed_at)}
                    </p>
                    <small>Training record only. No tax or regulatory accreditation.</small>
                  </div>
                  <button onClick={() => window.print()}>Print or save certificate as PDF</button>
                </>
              ) : page.scores.length >= page.limit ? (
                <p>Contact your trainer for a refresher session.</p>
              ) : page.deadline ? (
                <Action
                  label="Submit answers"
                  submit={(d) =>
                    send({
                      action: "submit",
                      answers: page.questions.map((_, i) => Number(d["q" + i])),
                    })
                  }
                >
                  <p>Due {dateTime(page.deadline)}. Expired attempts receive zero.</p>
                  {page.questions.map((q, i) => (
                    <section key={i}>
                      <b>{q.prompt}</b>
                      {q.choices.map((c, j) => (
                        <label key={c}>
                          <input type="radio" required name={"q" + i} value={j} />
                          {c}
                        </label>
                      ))}
                    </section>
                  ))}
                </Action>
              ) : (
                <Action label="Start assessment" submit={() => send({ action: "start" })} />
              )}
              {page.rating ? (
                <p>Feedback recorded · {page.rating}/5</p>
              ) : (
                <Action
                  label="Submit feedback"
                  submit={(d) =>
                    send({ action: "feedback", rating: Number(d.rating), feedback: d.feedback })
                  }
                >
                  <label>
                    Overall rating
                    <select name="rating" required>
                      <option value="">Select rating</option>
                      {[1, 2, 3, 4, 5].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Comments or training requests
                    <textarea name="feedback" />
                  </label>
                </Action>
              )}
            </>
          ) : (
            <p>Assessments open after your trainer confirms delivery and attendance.</p>
          )}
        </>
      )}
    </main>
  );
}
