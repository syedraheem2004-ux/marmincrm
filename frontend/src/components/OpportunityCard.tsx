
import {
  Building2,
  CalendarDays,
  UserRound,
  Pencil,
  Eye,
  Lock,
  TrendingUp,
  ShieldCheck,
} from "lucide-react";

import type {
  Opportunity,
} from "../types/opportunity";

import {
  getOpportunityStageConfig,
} from "../types/opportunity";

import {
  getOpportunityPermissions,
} from "../utils/opportunityPermissions";

import "./OpportunityCard.css";

interface OpportunityCardProps {
  opportunity: Opportunity;
  userId: number;
  userRole: string;
  companyName?: string;
  ownerName?: string;
  onView: (opportunity: Opportunity) => void;
  onEdit: (opportunity: Opportunity) => void;
}

function formatMoney(
  value: string | number,
  currency: string
): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${currency} -`;
  }

  return `${currency} ${amount.toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

function formatDate(
  value: string | null
): string {
  if (!value) {
    return "Not scheduled";
  }

  const date = new Date(
    `${value}T00:00:00`
  );

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(
    "en-GB",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }
  );
}

export default function OpportunityCard({
  opportunity,
  userId,
  userRole,
  companyName,
  ownerName,
  onView,
  onEdit,
}: OpportunityCardProps) {
  const permissions =
    getOpportunityPermissions(
      opportunity,
      {
        userId,
        userRole,
      }
    );

  const stageConfig =
    getOpportunityStageConfig(
      opportunity.stage
    );

  const amount = Number(
    opportunity.estimated_value
  );

  const probability = Math.min(
    100,
    Math.max(0, opportunity.probability)
  );

  const weightedValue =
    Number.isFinite(amount)
      ? amount * (probability / 100)
      : 0;

  const displayCompany =
    companyName ||
    `Lead #${opportunity.lead_id}`;

  const displayOwner =
    ownerName ||
    `Owner #${opportunity.owner_id}`;

  function handleView() {
    if (!permissions.canView) {
      return;
    }

    onView(opportunity);
  }

  function handleEdit() {
    if (!permissions.canEdit) {
      return;
    }

    onEdit(opportunity);
  }

  if (!permissions.canView) {
    return (
      <article className="opp-card opp-card-restricted">
        <Lock size={20} />

        <p>Access restricted</p>
      </article>
    );
  }

  return (
    <article
      className={[
        "opp-card",
        permissions.isClosed
          ? "opp-card-closed"
          : "",
        permissions.isReadOnly
          ? "opp-card-readonly"
          : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        borderTopColor: stageConfig.color,
      }}
    >
      <div className="opp-card-header">
        <div className="opp-card-company">
          <Building2 size={15} />

          <span>{displayCompany}</span>
        </div>

        {permissions.isReadOnly && (
          <span
            className="opp-card-lock"
            title={
              permissions.restrictionReason ||
              "Read-only opportunity"
            }
          >
            <Lock size={15} />
          </span>
        )}
      </div>

      <h3 className="opp-card-title">
        {opportunity.title}
      </h3>

      <div
        className="opp-card-stage"
        style={{
          color: stageConfig.color,
          background: stageConfig.background,
        }}
      >
        {stageConfig.label}
      </div>

      {opportunity.description && (
        <p className="opp-card-description">
          {opportunity.description}
        </p>
      )}

      <div className="opp-card-value">
        <span>Estimated value</span>

        <strong>
          {formatMoney(
            opportunity.estimated_value,
            opportunity.currency
          )}
        </strong>
      </div>

      <div className="opp-card-probability">
        <div className="opp-card-probability-label">
          <span>Win probability</span>

          <strong>{probability}%</strong>
        </div>

        <div
          className="opp-card-progress"
          role="progressbar"
          aria-label="Win probability"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={probability}
        >
          <div
            className="opp-card-progress-fill"
            style={{
              width: `${probability}%`,
              background: stageConfig.color,
            }}
          />
        </div>
      </div>

      {!permissions.isClosed && (
        <div className="opp-card-forecast">
          <TrendingUp size={15} />

          <div>
            <span>Weighted forecast</span>

            <strong>
              {formatMoney(
                weightedValue,
                opportunity.currency
              )}
            </strong>
          </div>
        </div>
      )}

      <div className="opp-card-meta">
        <div className="opp-card-meta-row">
          <UserRound size={15} />

          <div>
            <span>Owner</span>

            <strong>{displayOwner}</strong>
          </div>

          {permissions.isOwner && (
            <span className="opp-card-own-label">
              You
            </span>
          )}
        </div>

        <div className="opp-card-meta-row">
          <CalendarDays size={15} />

          <div>
            <span>
              {permissions.isClosed
                ? "Actual close date"
                : "Expected close date"}
            </span>

            <strong>
              {formatDate(
                permissions.isClosed
                  ? opportunity.actual_close_date
                  : opportunity.expected_close_date
              )}
            </strong>
          </div>
        </div>
      </div>

      {permissions.isReadOnly && (
        <div className="opp-card-permission">
          <ShieldCheck size={17} />

          <div>
            <strong>
              {permissions.isClosed
                ? "Closed opportunity"
                : "Read-only opportunity"}
            </strong>

            <p>
              {permissions.restrictionReason}
            </p>
          </div>
        </div>
      )}

      <div className="opp-card-actions">
        <button
          type="button"
          className="opp-card-button opp-card-view"
          onClick={handleView}
          aria-label={
            `View ${opportunity.title}`
          }
        >
          <Eye size={15} />
          View
        </button>

        {permissions.canEdit && (
          <button
            type="button"
            className="opp-card-button opp-card-edit"
            onClick={handleEdit}
            aria-label={
              `Edit ${opportunity.title}`
            }
          >
            <Pencil size={15} />
            Edit
          </button>
        )}
      </div>
    </article>
  );
}
