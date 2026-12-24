
import { useState } from "react";
import type { FormEvent } from "react";
import axios from "axios";
import { X } from "lucide-react";

import type {
  Lead,
  LeadCreate,
  LeadPriority,
  LeadSource,
} from "../types/lead";

import {
  LEAD_SOURCE_LABELS,
  LEAD_PRIORITY_LABELS,
} from "../types/lead";

import { getLeadError } from "../services/leadService";

interface LeadFormProps {
  lead?: Lead | null;
  isManager: boolean;
  onClose: () => void;
  onSubmit: (data: LeadCreate) => Promise<void>;
  onUnauthorized: () => void;
}

export default function LeadForm({
  lead,
  isManager,
  onClose,
  onSubmit,
  onUnauthorized,
}: LeadFormProps) {
  const [companyName, setCompanyName] = useState(
    lead?.company_name ?? ""
  );

  const [contactName, setContactName] = useState(
    lead?.contact_name ?? ""
  );

  const [email, setEmail] = useState(lead?.email ?? "");
  const [phone, setPhone] = useState(lead?.phone ?? "");
  const [country, setCountry] = useState(lead?.country ?? "");

  const [industry, setIndustry] = useState(
    lead?.industry ?? ""
  );

  const [erpSystem, setErpSystem] = useState(
    lead?.erp_system ?? ""
  );

  const [source, setSource] = useState<LeadSource>(
    lead?.source ?? "other"
  );

  const [priority, setPriority] = useState<LeadPriority>(
    lead?.priority ?? "medium"
  );

  const [notes, setNotes] = useState(lead?.notes ?? "");

  const [ownerId, setOwnerId] = useState(
    lead ? String(lead.owner_id) : ""
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (
      companyName.trim().length < 2 ||
      country.trim().length < 2
    ) {
      setError("Company name and country are required.");
      return;
    }

    const data: LeadCreate = {
      company_name: companyName.trim(),
      contact_name: contactName.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      country: country.trim(),
      industry: industry.trim() || null,
      erp_system: erpSystem.trim() || null,
      source,
      priority,
      notes: notes.trim() || null,
    };

    if (isManager && ownerId.trim()) {
      const parsedOwnerId = Number(ownerId);

      if (
        !Number.isSafeInteger(parsedOwnerId) ||
        parsedOwnerId <= 0
      ) {
        setError("Enter a valid employee ID.");
        return;
      }

      if (!lead || parsedOwnerId !== lead.owner_id) {
        data.owner_id = parsedOwnerId;
      }
    }

    setSaving(true);

    try {
      await onSubmit(data);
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
        className="lm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-form-title"
      >
        <div className="lm-modal-header">
          <div>
            <h2 id="lead-form-title">
              {lead ? "Edit Lead" : "Create New Lead"}
            </h2>
            <p>Enter prospect and business information.</p>
          </div>

          <button
            type="button"
            className="lm-icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close form"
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
          <div className="lm-form-grid">
            <label>
              Company Name *
              <input
                required
                minLength={2}
                maxLength={200}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Company name"
              />
            </label>

            <label>
              Contact Name
              <input
                maxLength={150}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Contact person"
              />
            </label>

            <label>
              Email Address
              <input
                type="email"
                maxLength={255}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contact@example.com"
              />
            </label>

            <label>
              Phone Number
              <input
                type="tel"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+971 50 123 4567"
              />
            </label>

            <label>
              Country *
              <input
                required
                minLength={2}
                maxLength={100}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="UAE"
              />
            </label>

            <label>
              Industry
              <input
                maxLength={100}
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="Manufacturing"
              />
            </label>

            <label>
              ERP System
              <input
                maxLength={100}
                value={erpSystem}
                onChange={(e) => setErpSystem(e.target.value)}
                placeholder="SAP / Oracle / Dynamics"
              />
            </label>

            <label>
              Lead Source
              <select
                value={source}
                onChange={(e) =>
                  setSource(e.target.value as LeadSource)
                }
              >
                {Object.entries(LEAD_SOURCE_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </label>

            <label>
              Priority
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as LeadPriority)
                }
              >
                {Object.entries(LEAD_PRIORITY_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  )
                )}
              </select>
            </label>

            {isManager && (
              <label>
                Assigned Employee ID
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  placeholder="Default: current user"
                  required={Boolean(lead)}
                />
                <small>
                  Must be an active sales team employee.
                </small>
              </label>
            )}
          </div>

          <label>
            Notes
            <textarea
              rows={4}
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Customer requirements and discussion notes"
            />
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
              disabled={saving}
            >
              {saving
                ? "Saving..."
                : lead
                ? "Save Changes"
                : "Create Lead"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
