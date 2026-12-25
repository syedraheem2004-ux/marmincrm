import { useRef, useState } from "react";
import type { FormEvent } from "react";

import {
  X,
  BriefcaseBusiness,
  AlertCircle,
  LoaderCircle,
  Save,
  TrendingUp,
} from "lucide-react";

import type {
  Opportunity,
  OpportunityCreate,
  OpportunityUpdate,
  OpportunityCurrency,
} from "../types/opportunity";

import {
  OPPORTUNITY_CURRENCIES,
  getOpportunityStageConfig,
  canAssignOpportunityOwner,
} from "../types/opportunity";

import {
  createOpportunity,
  updateOpportunity,
  getOpportunityErrorMessage,
  isOpportunityAuthenticationError,
} from "../services/opportunityService";

import {
  getOpportunityPermissions,
  canCreateSalesOpportunity,
} from "../utils/opportunityPermissions";

import "./OpportunityForm.css";

export interface OpportunityLeadOption {
  id: number;
  company_name: string;
  status: string;
  owner_id: number;
}

export interface OpportunityOwnerOption {
  id: number;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface OpportunityFormProps {
  token: string;
  userId: number;
  userRole: string;
  leads: OpportunityLeadOption[];
  owners?: OpportunityOwnerOption[];
  opportunity?: Opportunity | null;
  onClose: () => void;
  onSuccess: (opportunity: Opportunity) => void;
  onUnauthorized?: () => void;
}

interface FormValues {
  lead_id: string;
  owner_id: string;
  title: string;
  description: string;
  estimated_value: string;
  currency: OpportunityCurrency;
  expected_close_date: string;
  notes: string;
}

type FormErrors = Partial<
  Record<keyof FormValues, string>
>;

function getTodayDate(): string {
  const now = new Date();

  const year = now.getFullYear();

  const month = String(
    now.getMonth() + 1
  ).padStart(2, "0");

  const day = String(
    now.getDate()
  ).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatMoney(
  value: string,
  currency: OpportunityCurrency
): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${currency} 0.00`;
  }

  return `${currency} ${amount.toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

export default function OpportunityForm({
  token,
  userId,
  userRole,
  leads,
  owners = [],
  opportunity = null,
  onClose,
  onSuccess,
  onUnauthorized,
}: OpportunityFormProps) {
  const isEditMode = opportunity !== null;

  const context = { userId, userRole };
  const permissions = opportunity
    ? getOpportunityPermissions(opportunity, context)
    : null;

  const hasPermission = permissions
    ? permissions.canEdit
    : canCreateSalesOpportunity(context);

  const canAssignOwner = permissions
    ? permissions.canAssignOwner
    : hasPermission && canAssignOpportunityOwner(userRole);

  const savingRef = useRef(false);

  const [form, setForm] = useState<FormValues>({
    lead_id: opportunity
      ? String(opportunity.lead_id)
      : "",

    owner_id: opportunity
      ? String(opportunity.owner_id)
      : "",

    title: opportunity?.title ?? "",

    description:
      opportunity?.description ?? "",

    estimated_value:
      opportunity?.estimated_value ?? "0",

    currency:
      opportunity?.currency ?? "USD",

    expected_close_date:
      opportunity?.expected_close_date ?? "",

    notes: opportunity?.notes ?? "",
  });

  const [errors, setErrors] =
    useState<FormErrors>({});

  const [apiError, setApiError] =
    useState("");

  const [saving, setSaving] =
    useState(false);

  const eligibleLeads = leads.filter(
    (lead) =>
      hasPermission &&
      lead.status === "qualified" &&
      (
        canAssignOwner ||
        lead.owner_id === userId
      )
  );

  const eligibleOwners = owners.filter(
    (owner) =>
      owner.is_active &&
      [
        "Super Admin",
        "Sales Manager",
        "Sales Executive",
      ].includes(owner.role)
  );

  const selectedLead = leads.find(
    (lead) =>
      String(lead.id) === form.lead_id
  );

  const stageConfig =
    getOpportunityStageConfig(
      opportunity?.stage ?? "discovery"
    );

  const numericValue =
    Number(form.estimated_value);

  const weightedValue =
    Number.isFinite(numericValue) &&
    numericValue >= 0
      ? (
          numericValue *
          stageConfig.probability /
          100
        ).toFixed(2)
      : "0.00";

  function updateField<
    K extends keyof FormValues
  >(
    field: K,
    value: FormValues[K]
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [field]: undefined,
    }));

    setApiError("");
  }

  function handleLeadChange(
    leadId: string
  ) {
    const lead = eligibleLeads.find(
      (item) =>
        String(item.id) === leadId
    );

    setForm((previous) => ({
      ...previous,
      lead_id: leadId,
      owner_id: "",
      title:
        previous.title.trim() ||
        (
          lead
            ? `${lead.company_name} - E-Invoicing Integration`
            : ""
        ),
    }));

    setErrors((previous) => ({
      ...previous,
      lead_id: undefined,
      title: undefined,
      owner_id: undefined,
    }));

    setApiError("");
  }

  function validateForm(): boolean {
    const nextErrors: FormErrors = {};

    if (!isEditMode) {
      if (!form.lead_id) {
        nextErrors.lead_id =
          "Please select a qualified lead.";
      } else if (
        !eligibleLeads.some(
          (lead) =>
            String(lead.id) ===
            form.lead_id
        )
      ) {
        nextErrors.lead_id =
          "The selected lead is not eligible.";
      }
    }

    const title = form.title.trim();

    if (title.length < 2) {
      nextErrors.title =
        "Title must contain at least 2 characters.";
    } else if (title.length > 200) {
      nextErrors.title =
        "Title cannot exceed 200 characters.";
    }

    const amount =
      form.estimated_value.trim();

    if (!amount) {
      nextErrors.estimated_value =
        "Please enter an estimated value.";
    } else if (
      !/^\d+(\.\d{1,2})?$/.test(amount)
    ) {
      nextErrors.estimated_value =
        "Enter a non-negative amount with up to 2 decimal places.";
    } else {
      const integerPart =
        amount
          .split(".")[0]
          .replace(/^0+/, "");

      if (integerPart.length > 13) {
        nextErrors.estimated_value =
          "Estimated value exceeds the allowed maximum.";
      }
    }

    if (
      !OPPORTUNITY_CURRENCIES.some(
        (item) =>
          item.value === form.currency
      )
    ) {
      nextErrors.currency =
        "Please select a valid currency.";
    }

    const dateChanged =
      form.expected_close_date !==
      (
        opportunity?.expected_close_date ??
        ""
      );

    if (
      form.expected_close_date &&
      (!isEditMode || dateChanged) &&
      form.expected_close_date <
        getTodayDate()
    ) {
      nextErrors.expected_close_date =
        "Expected close date cannot be in the past.";
    }

    if (
      form.description.trim().length > 5000
    ) {
      nextErrors.description =
        "Description cannot exceed 5000 characters.";
    }

    if (
      form.notes.trim().length > 5000
    ) {
      nextErrors.notes =
        "Notes cannot exceed 5000 characters.";
    }

    const ownerChanged =
      form.owner_id !==
      (
        opportunity
          ? String(opportunity.owner_id)
          : ""
      );

    if (
      canAssignOwner &&
      form.owner_id &&
      (!isEditMode || ownerChanged) &&
      !eligibleOwners.some(
        (owner) =>
          String(owner.id) ===
          form.owner_id
      )
    ) {
      nextErrors.owner_id =
        "Please select an active sales employee.";
    }

    if (
      isEditMode &&
      canAssignOwner &&
      !form.owner_id
    ) {
      nextErrors.owner_id =
        "An opportunity must have an owner.";
    }

    setErrors(nextErrors);

    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (savingRef.current || saving || !hasPermission) {
      return;
    }

    setApiError("");

    if (!validateForm()) {
      return;
    }

    savingRef.current = true;
    setSaving(true);

    let result: Opportunity;

    try {
      if (opportunity) {
        const payload: OpportunityUpdate = {};

        const title = form.title.trim();

        const description =
          form.description.trim() || null;

        const notes =
          form.notes.trim() || null;

        const expectedDate =
          form.expected_close_date || null;

        if (title !== opportunity.title) {
          payload.title = title;
        }

        if (
          description !==
          opportunity.description
        ) {
          payload.description = description;
        }

        if (
          Number(form.estimated_value) !==
          Number(opportunity.estimated_value)
        ) {
          payload.estimated_value =
            form.estimated_value.trim();
        }

        if (
          form.currency !== opportunity.currency
        ) {
          payload.currency = form.currency;
        }

        if (
          expectedDate !==
          opportunity.expected_close_date
        ) {
          payload.expected_close_date =
            expectedDate;
        }

        if (notes !== opportunity.notes) {
          payload.notes = notes;
        }

        if (
          canAssignOwner &&
          form.owner_id &&
          Number(form.owner_id) !==
            opportunity.owner_id
        ) {
          payload.owner_id =
            Number(form.owner_id);
        }

        if (
          Object.keys(payload).length === 0
        ) {
          setApiError(
            "No changes were made."
          );
          return;
        }

        result = await updateOpportunity(
          token,
          opportunity.id,
          payload
        );
      } else {
        const payload: OpportunityCreate = {
          lead_id: Number(form.lead_id),

          title: form.title.trim(),

          description:
            form.description.trim() || null,

          estimated_value:
            form.estimated_value.trim(),

          currency: form.currency,

          expected_close_date:
            form.expected_close_date || null,

          notes:
            form.notes.trim() || null,
        };

        if (
          canAssignOwner &&
          form.owner_id
        ) {
          payload.owner_id =
            Number(form.owner_id);
        }

        result = await createOpportunity(
          token,
          payload
        );
      }
    } catch (error: unknown) {
      setApiError(
        getOpportunityErrorMessage(error)
      );

      if (
        isOpportunityAuthenticationError(error)
      ) {
        onUnauthorized?.();
      }

      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }

    onSuccess(result);
  }

  if (!hasPermission) {
    return (
      <div className="op-form-overlay">
        <section
          className="op-form-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="op-form-denied"
        >
          <div className="op-form-header">
            <h2 id="op-form-denied">
              Access Restricted
            </h2>

            <button
              type="button"
              className="op-form-close"
              onClick={onClose}
              aria-label="Close form"
            >
              <X size={22} />
            </button>
          </div>

          <div className="op-form-body">
            <div
              className="op-form-alert"
              role="alert"
            >
              <AlertCircle size={20} />

              <span>
                {permissions?.restrictionReason ||
                  "You do not have permission to create this opportunity."}
              </span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className="op-form-overlay"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <section
        className="op-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="op-form-title"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <div className="op-form-header">
          <div className="op-form-heading">
            <div className="op-form-icon">
              <BriefcaseBusiness size={24} />
            </div>

            <div>
              <h2 id="op-form-title">
                {isEditMode
                  ? "Edit Opportunity"
                  : "Create Opportunity"}
              </h2>

              <p>
                {isEditMode
                  ? "Update commercial opportunity details."
                  : "Add a qualified lead to your sales pipeline."}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="op-form-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close form"
          >
            <X size={22} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="op-form"
        >
          <div className="op-form-body">
            {apiError && (
              <div
                className="op-form-alert"
                role="alert"
              >
                <AlertCircle size={20} />
                <span>{apiError}</span>
              </div>
            )}

            <fieldset
              className="op-form-fieldset"
              disabled={saving}
            >
              <div className="op-form-field">
                <label htmlFor="op-lead">
                  Qualified Lead
                  <span>*</span>
                </label>

                {isEditMode ? (
                  <input
                    id="op-lead"
                    value={
                      selectedLead?.company_name ??
                      `Lead #${form.lead_id}`
                    }
                    disabled
                  />
                ) : (
                  <select
                    id="op-lead"
                    value={form.lead_id}
                    onChange={(event) =>
                      handleLeadChange(
                        event.target.value
                      )
                    }
                    className={
                      errors.lead_id
                        ? "op-input-error"
                        : ""
                    }
                    required
                  >
                    <option value="">
                      Select qualified lead
                    </option>

                    {eligibleLeads.map(
                      (lead) => (
                        <option
                          key={lead.id}
                          value={lead.id}
                        >
                          {lead.company_name}
                          {" (#"}
                          {lead.id}
                          {")"}
                        </option>
                      )
                    )}
                  </select>
                )}

                {errors.lead_id && (
                  <small className="op-form-error">
                    {errors.lead_id}
                  </small>
                )}

                {!isEditMode &&
                  eligibleLeads.length === 0 && (
                    <small className="op-form-hint">
                      No eligible qualified leads
                      are currently available.
                    </small>
                  )}

                {isEditMode && (
                  <small className="op-form-hint">
                    The original lead cannot be
                    changed.
                  </small>
                )}
              </div>

              <div className="op-form-field">
                <label htmlFor="op-title">
                  Opportunity Title
                  <span>*</span>
                </label>

                <input
                  id="op-title"
                  value={form.title}
                  maxLength={200}
                  placeholder="Enter opportunity title"
                  onChange={(event) =>
                    updateField(
                      "title",
                      event.target.value
                    )
                  }
                  className={
                    errors.title
                      ? "op-input-error"
                      : ""
                  }
                  required
                />

                {errors.title && (
                  <small className="op-form-error">
                    {errors.title}
                  </small>
                )}
              </div>

              <div className="op-form-grid">
                <div className="op-form-field">
                  <label htmlFor="op-value">
                    Estimated Value
                    <span>*</span>
                  </label>

                  <input
                    id="op-value"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={form.estimated_value}
                    onChange={(event) =>
                      updateField(
                        "estimated_value",
                        event.target.value
                      )
                    }
                    className={
                      errors.estimated_value
                        ? "op-input-error"
                        : ""
                    }
                    required
                  />

                  {errors.estimated_value && (
                    <small className="op-form-error">
                      {errors.estimated_value}
                    </small>
                  )}
                </div>

                <div className="op-form-field">
                  <label htmlFor="op-currency">
                    Currency
                    <span>*</span>
                  </label>

                  <select
                    id="op-currency"
                    value={form.currency}
                    onChange={(event) =>
                      updateField(
                        "currency",
                        event.target.value as
                          OpportunityCurrency
                      )
                    }
                  >
                    {OPPORTUNITY_CURRENCIES.map(
                      (item) => (
                        <option
                          key={item.value}
                          value={item.value}
                        >
                          {item.label}
                        </option>
                      )
                    )}
                  </select>

                  {errors.currency && (
                    <small className="op-form-error">
                      {errors.currency}
                    </small>
                  )}
                </div>

                <div className="op-form-field">
                  <label htmlFor="op-date">
                    Expected Close Date
                  </label>

                  <input
                    id="op-date"
                    type="date"
                    min={
                      isEditMode
                        ? undefined
                        : getTodayDate()
                    }
                    value={
                      form.expected_close_date
                    }
                    onChange={(event) =>
                      updateField(
                        "expected_close_date",
                        event.target.value
                      )
                    }
                    className={
                      errors.expected_close_date
                        ? "op-input-error"
                        : ""
                    }
                  />

                  {errors.expected_close_date && (
                    <small className="op-form-error">
                      {errors.expected_close_date}
                    </small>
                  )}
                </div>

                <div className="op-form-field">
                  <label htmlFor="op-owner">
                    Opportunity Owner
                  </label>

                  {canAssignOwner ? (
                    <select
                      id="op-owner"
                      value={form.owner_id}
                      onChange={(event) =>
                        updateField(
                          "owner_id",
                          event.target.value
                        )
                      }
                    >
                      {!isEditMode && (
                        <option value="">
                          Use lead owner
                        </option>
                      )}

                      {isEditMode &&
                        !eligibleOwners.some(
                          (owner) =>
                            owner.id ===
                            opportunity?.owner_id
                        ) && (
                          <option
                            value={
                              opportunity?.owner_id
                            }
                          >
                            Current owner
                            {" (#"}
                            {opportunity?.owner_id}
                            {")"}
                          </option>
                        )}

                      {eligibleOwners.map(
                        (owner) => (
                          <option
                            key={owner.id}
                            value={owner.id}
                          >
                            {owner.full_name}
                            {" - "}
                            {owner.role}
                          </option>
                        )
                      )}
                    </select>
                  ) : (
                    <input
                      id="op-owner"
                      value="Assigned to you"
                      disabled
                    />
                  )}

                  {errors.owner_id && (
                    <small className="op-form-error">
                      {errors.owner_id}
                    </small>
                  )}
                </div>
              </div>

              <div className="op-form-field">
                <label htmlFor="op-description">
                  Description
                </label>

                <textarea
                  id="op-description"
                  rows={4}
                  maxLength={5000}
                  value={form.description}
                  placeholder="Describe customer requirements and integration scope..."
                  onChange={(event) =>
                    updateField(
                      "description",
                      event.target.value
                    )
                  }
                />

                {errors.description && (
                  <small className="op-form-error">
                    {errors.description}
                  </small>
                )}
              </div>

              <div className="op-form-field">
                <label htmlFor="op-notes">
                  Notes
                </label>

                <textarea
                  id="op-notes"
                  rows={3}
                  maxLength={5000}
                  value={form.notes}
                  placeholder="Add commercial or technical notes..."
                  onChange={(event) =>
                    updateField(
                      "notes",
                      event.target.value
                    )
                  }
                />

                {errors.notes && (
                  <small className="op-form-error">
                    {errors.notes}
                  </small>
                )}
              </div>

              <div className="op-form-summary">
                <div className="op-summary-stage">
                  <span>Sales Stage</span>

                  <strong
                    style={{
                      color: stageConfig.color,
                    }}
                  >
                    {stageConfig.label}
                  </strong>

                  <small>
                    {stageConfig.probability}%
                    {" probability"}
                  </small>
                </div>

                <div className="op-summary-value">
                  <span>
                    <TrendingUp size={15} />
                    Weighted Forecast
                  </span>

                  <strong>
                    {formatMoney(
                      weightedValue,
                      form.currency
                    )}
                  </strong>

                  <small>
                    Estimated value × probability
                  </small>
                </div>
              </div>
            </fieldset>
          </div>

          <div className="op-form-footer">
            <button
              type="button"
              className="op-form-cancel"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="op-form-submit"
              disabled={
                saving ||
                (
                  !isEditMode &&
                  eligibleLeads.length === 0
                )
              }
            >
              {saving ? (
                <>
                  <LoaderCircle
                    size={18}
                    className="op-form-spinner"
                  />
                  Saving...
                </>
              ) : (
                <>
                  <Save size={18} />

                  {isEditMode
                    ? "Save Changes"
                    : "Create Opportunity"}
                </>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
