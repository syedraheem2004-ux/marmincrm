import { useState } from "react";
import { api, dateTime } from "../services/workspace";
import type { Panel, View } from "../types/hub";
import { Files } from "../components/HubFiles";
import Action from "../components/Action";

function Program({ refresh }: Panel) {
  const [count, setCount] = useState(1);
  return (
    <details>
      <summary>Create program and assessment</summary>
      <Action
        label="Create program"
        refresh={refresh}
        submit={async (d) => {
          await api.post("/ops/programs", {
            name: d.name,
            topics: d.topics
              .split("\n")
              .map((t) => t.trim())
              .filter(Boolean),
            material: d.material,
            pass_mark: Number(d.pass),
            minutes: Number(d.minutes),
            attempt_limit: Number(d.attempts),
            questions: Array.from({ length: count }, (_, i) => ({
              prompt: d["q" + i],
              choices: d["c" + i]
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean),
              answer: Number(d["a" + i]) - 1,
            })),
          });
          setCount(1);
        }}
      >
        <label>
          Program name
          <input name="name" required />
        </label>
        <label>
          Topics · one per line
          <textarea name="topics" required />
        </label>
        <label>
          Learning guide or resource link
          <textarea name="material" required />
        </label>
        <div className="hub-row">
          <label>
            Pass mark %
            <input name="pass" type="number" min={1} max={100} defaultValue={80} required />
          </label>
          <label>
            Minutes
            <input name="minutes" type="number" min={1} max={180} defaultValue={15} required />
          </label>
          <label>
            Attempts
            <input name="attempts" type="number" min={1} max={10} defaultValue={3} required />
          </label>
        </div>
        {Array.from({ length: count }, (_, i) => (
          <section key={i}>
            <label>
              Question {i + 1}
              <input required name={"q" + i} />
            </label>
            <label>
              Choices · 2 to 6 lines
              <textarea required name={"c" + i} />
            </label>
            <label>
              Correct choice number (first = 1)
              <input type="number" name={"a" + i} min={1} max={6} required />
            </label>
          </section>
        ))}
        <button type="button" disabled={count >= 50} onClick={() => setCount(count + 1)}>
          Add question
        </button>
        {count > 1 && (
          <button type="button" onClick={() => setCount(count - 1)}>
            Remove last
          </button>
        )}
      </Action>
    </details>
  );
}

type Session = View["sessions"][number];
function Schedule({ panel, session: s }: { panel: Panel; session?: Session }) {
  const { data, refresh, root } = panel;
  return (
    <details>
      <summary>{s ? "Change date or location" : "Schedule training"}</summary>
      <Action
        label={s ? "Reschedule" : "Book session"}
        refresh={refresh}
        submit={(d) => {
          const fields = {
            mode: d.mode,
            language: d.language,
            duration: Number(d.duration),
            location: d.location,
            zone: d.zone,
            starts_at: new Date(d.starts_at).toISOString(),
          };
          return s
            ? api.patch(root + "/sessions/" + s.id, fields)
            : api.post(root + "/sessions", {
                ...fields,
                trainer_id: Number(d.trainer),
                program_id: Number(d.program),
              });
        }}
      >
        {!s && (
          <>
            <label>
              Program
              <select name="program" required>
                {data.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Trainer
              <select name="trainer" required>
                {data.trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="hub-row">
          <label>
            Start · your device time
            <input name="starts_at" type="datetime-local" required />
          </label>
          <label>
            Invitation time zone
            <input name="zone" defaultValue={s?.zone ?? "Asia/Dubai"} required />
          </label>
          <label>
            Duration in minutes
            <input
              type="number"
              name="duration"
              min={10}
              max={480}
              required
              defaultValue={s?.duration ?? 60}
            />
          </label>
        </div>
        <label>
          Meeting link or venue
          <input name="location" required defaultValue={s?.location} />
        </label>
        <label>
          Language
          <input name="language" required defaultValue={s?.language ?? "English"} />
        </label>
        <label>
          Delivery
          <select name="mode" defaultValue={s?.mode}>
            {["Online", "On site", "Hybrid", "Recorded", "Self-paced"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </Action>
    </details>
  );
}

function Learner({ panel, e }: { panel: Panel; e: View["participants"][number] }) {
  const { data, root, edit, refresh } = panel;
  const [link, setLink] = useState("");
  const endpoint = root + "/participants/" + e.id + "/access";
  return (
    <section>
      <b>{data.contacts.find((c) => c.id === e.contact_id)?.name}</b> · {e.attendance} ·{" "}
      {e.certificate || "Not certified"}
      <p>
        Scores ·{" "}
        {data.attempts
          .filter((a) => a.enrolment_id === e.id)
          .map((a) => a.score + "%")
          .join(", ") || "No attempts"}
        {e.rating && " · Feedback " + e.rating + "/5 · " + e.feedback}
      </p>
      {edit && (
        <>
          <div className="hub-inline">
            <Action
              label="Issue private link"
              submit={async () => {
                const r = await api.post(endpoint);
                setLink(location.origin + "/learn#" + r.data.token);
              }}
            />
            <Action
              label="Revoke link"
              refresh={refresh}
              submit={async () => {
                await api.post(endpoint + "?revoke=true");
                setLink("");
              }}
            />
          </div>
          {link && (
            <label>
              Valid for seven days · copy privately. Reissuing invalidates earlier links.
              <input readOnly value={link} onFocus={(ev) => ev.currentTarget.select()} />
            </label>
          )}
        </>
      )}
    </section>
  );
}

export default function Training(panel: Panel) {
  const { data, refresh, root, role, edit } = panel;
  const [filter, setFilter] = useState("");
  const [month, setMonth] = useState("");
  return (
    <>
      <h2>Platform training</h2>
      <p>Schedule customer sessions, share materials and check learning outcomes.</p>
      {["Training Manager", "Super Admin"].includes(role) && <Program {...panel} />}
      <details>
        <summary>Knowledge base · {data.programs.length} programs</summary>
        {data.programs.map((p) => (
          <section key={p.id}>
            <b>{p.name}</b>
            <p>{p.material}</p>
            <small>
              {p.pass_mark}% to pass · {p.minutes} minutes · {p.attempt_limit} attempts
            </small>
          </section>
        ))}
      </details>
      {edit && role !== "Platform Trainer" && <Schedule panel={panel} />}
      <div className="hub-row">
        <label>
          Calendar month
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <label>
          Session status
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All</option>
            <option>Scheduled</option>
            <option>Delivered</option>
          </select>
        </label>
      </div>
      {data.sessions
        .filter(
          (s) =>
            (!filter || s.state === filter) &&
            (!month || new Date(s.starts_at).toLocaleDateString("sv-SE").startsWith(month)),
        )
        .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
        .map((s) => {
          const p = data.programs.find((p) => p.id === s.program_id)!;
          const url = root + "/sessions/" + s.id;
          const people = data.participants.filter((e) => e.session_id === s.id);
          const available = data.contacts.filter(
            (c) => c.email && !people.some((e) => e.contact_id === c.id),
          );
          return (
            <article key={s.id}>
              <small>
                {dateTime(s.starts_at)} · {s.duration} min · {s.state}
              </small>
              <h2>{p.name}</h2>
              <p>
                {s.location} · {s.mode} · {s.language} ·{" "}
                {data.trainers.find((t) => t.id === s.trainer_id)?.full_name}
              </p>
              <progress value={s.completed_topics.length} max={p.topics.length} />
              <small>
                {s.completed_topics.length} / {p.topics.length} topics
              </small>
              <Files panel={panel} kind="training" id={s.id} upload={edit} />
              {edit && s.state === "Scheduled" && (
                <>
                  <Schedule panel={panel} session={s} />
                  {available.length ? (
                    <Action
                      label="Enrol and draft invitation"
                      refresh={refresh}
                      submit={(d) => api.post(url + "/enrol", { contact_id: Number(d.contact) })}
                    >
                      <label>
                        Participant
                        <select name="contact">
                          {available.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} · {c.email}
                            </option>
                          ))}
                        </select>
                      </label>
                    </Action>
                  ) : (
                    <p>Add contacts with email in Customer Success to enrol more participants.</p>
                  )}
                  {people.length > 0 && (
                    <Action
                      label="Save attendance and topics"
                      refresh={refresh}
                      reset={false}
                      submit={(d, form) =>
                        api.post(url + "/progress", {
                          attendance: Object.fromEntries(
                            people.map((e) => [e.id, d["member" + e.id]]),
                          ),
                          topics: new FormData(form).getAll("topics"),
                          complete: d.complete === "on",
                        })
                      }
                    >
                      {people.map((e) => (
                        <label key={e.id}>
                          {data.contacts.find((c) => c.id === e.contact_id)?.name}
                          <select
                            required
                            name={"member" + e.id}
                            defaultValue={e.attendance === "Pending" ? "" : e.attendance}
                          >
                            <option value="">Attendance</option>
                            <option>Present</option>
                            <option>Absent</option>
                          </select>
                        </label>
                      ))}
                      {p.topics.map((t) => (
                        <label key={t}>
                          <input
                            type="checkbox"
                            name="topics"
                            value={t}
                            defaultChecked={s.completed_topics.includes(t)}
                          />
                          {t}
                        </label>
                      ))}
                      <label>
                        <input type="checkbox" name="complete" />
                        Finish delivery and open assessments
                      </label>
                    </Action>
                  )}
                </>
              )}
              {people.map((e) => (
                <Learner key={e.id} panel={panel} e={e} />
              ))}
            </article>
          );
        })}
    </>
  );
}
