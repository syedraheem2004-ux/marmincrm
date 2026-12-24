
import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { X, ArrowRight } from "lucide-react";

import type { Lead, LeadStatus } from "../types/lead";
import { LEAD_STATUS_LABELS } from "../types/lead";
import { getLeadError } from "../services/leadService";

interface LeadStatusFormProps {
  lead: Lead;
  isManager: boolean;
  onClose: () => void;
  onSubmit: (status: LeadStatus) => Promise<void>;
  onUnauthorized: () => void;
}

export function getAllowedStatuses(
  status: LeadStatus,
  isManager: boolean
): LeadStatus[] {
  switch (status) {
    case "new":
      return ["contacted", "unqualified"];

    case "contacted":
      return ["qualified", "unqualified"];

    case "qualified":
      return ["contacted", "unqualified"];

    case "unqualified":
      return isManager ? ["contacted"] : [];

    case "converted":
      return [];

    default:
      return [];
  }
}

export default function LeadStatusForm({
  lead,
  isManager,
  onClose,
  onSubmit,
  onUnauthorized,
}: LeadStatusFormProps) {
  const allowedStatuses = getAllowedStatuses(
    lead.status,
    isManager
  );

  const [status, setStatus] = useState<LeadStatus>(
    allowedStatuses[0] ?? lead.status
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!allowedStatuses.includes(status)) {
      setError("This status transition is not permitted.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      await onSubmit(status);
      onClose();
    } catch (err) {
      if (
        axios.isAxiosError(err) &&
        err.response?.status === 401
      ) {
        onUnauthorized();
      } else {
        setError(getLeadError(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="lm-modal-overlay">
      <section
        className="lm-modal lm-small-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-status-title"
      >
        <div className="lm-modal-header">
          <div>
            <h2 id="lead-status-title">Update Lead Status</h2>
            <p>{lead.company_name}</p>
          </div>

          <button
            className="lm-icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="lm-error" role="alert">
            {error}
          </div>
        )}

        <form className="lm-form" onSubmit={handleSubmit}>
          <div className="lm-status-transition">
            <div>
              <small>Current Status</small>
              <span className={`lm-status ${lead.status}`}>
                {LEAD_STATUS_LABELS[lead.status]}
              </span>
            </div>

            <ArrowRight size={22} />

            <div>
              <small>New Status</small>
              <span className={`lm-status ${status}`}>
                {LEAD_STATUS_LABELS[status]}
              </span>
            </div>
          </div>

          <label>
            Select New Status
            <select
              value={status}
              disabled={!allowedStatuses.length}
              onChange={(e) =>
                setStatus(e.target.value as LeadStatus)
              }
            >
              {!allowedStatuses.length && (
                <option value={lead.status}>
                  No permitted transitions
                </option>
              )}

              {allowedStatuses.map((value) => (
                <option key={value} value={value}>
                  {LEAD_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          <div className="lm-modal-actions">
            <button
              type="button"
              className="lm-secondary-button"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="lm-primary-button"
              disabled={saving || !allowedStatuses.length}
            >
              {saving ? "Updating..." : "Update Status"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
