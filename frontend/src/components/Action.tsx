import { useState, type ReactNode } from "react";
import { message } from "../services/workspace";

interface Props {
  label: string;
  children?: ReactNode;
  submit: (fields: Record<string, string>, form: HTMLFormElement) => Promise<unknown>;
  refresh?: () => void;
  reset?: boolean;
}
export default function Action({ label, children, submit, refresh, reset = true }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const form = event.currentTarget;
        const fields = Object.fromEntries(new FormData(form)) as Record<string, string>;
        setBusy(true);
        setError("");
        try {
          await submit(fields, form);
          if (reset) form.reset();
          refresh?.();
        } catch (e) {
          setError(message(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        {children}
        <button type="submit">{busy ? "Saving…" : label}</button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
