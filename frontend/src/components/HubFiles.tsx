import Action from "./Action";
import { api } from "../services/workspace";
import type { Attachment, Panel } from "../types/hub";
export function Download({
  file,
  path,
  token,
}: {
  file: Attachment;
  path: string;
  token?: string;
}) {
  return (
    <Action
      label={"Download " + file.filename}
      submit={async () => {
        const r = await api.get(path + "/" + file.id, {
          responseType: "blob",
          headers: token ? { "X-Learner": token } : {},
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(r.data);
        a.download = file.filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }}
    />
  );
}
export function Files({
  panel,
  kind,
  id,
  upload,
}: {
  panel: Panel;
  kind: "training" | "mail";
  id: number;
  upload: boolean;
}) {
  const { root, data, refresh } = panel;
  return (
    <>
      {data.files
        .filter((f) => (kind === "training" ? f.session_id : f.message_id) === id)
        .map((f) => (
          <Download key={f.id} file={f} path={root + "/files"} />
        ))}
      {upload && (
        <details>
          <summary>{kind === "mail" ? "Attach file" : "Add learning material"}</summary>
          <Action
            label="Upload"
            refresh={refresh}
            submit={(_, form) => api.post(root + "/files/" + kind + "/" + id, new FormData(form))}
          >
            <label>
              Sanitized file · up to 2 MiB
              <input type="file" name="file" required />
            </label>
          </Action>
        </details>
      )}
    </>
  );
}
