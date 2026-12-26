
import { useState } from "react";
import type { FormEvent } from "react";

import {
  X,
  ArrowRight,
  AlertCircle,
  LoaderCircle,
  CheckCircle,
} from "lucide-react";

import type {
  Opportunity,
  OpportunityStage,
  OpportunityStageUpdate,
} from "../types/opportunity";

import {
  getOpportunityStageConfig,
  canTransitionOpportunity,
} from "../types/opportunity";

import "./OpportunityStage.css";

interface OpportunityStageDialogProps {
  opportunity: Opportunity;
  targetStage: OpportunityStage;
  saving: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (
    data: OpportunityStageUpdate
  ) => Promise<void>;
}

export default function OpportunityStageDialog({
  opportunity,
  targetStage,
  saving,
  error,
  onClose,
  onConfirm,
}: OpportunityStageDialogProps) {
  const [lossReason, setLossReason] =
    useState("");

  const [validationError, setValidationError] =
    useState("");

  const currentConfig =
    getOpportunityStageConfig(
      opportunity.stage
    );

  const targetConfig =
    getOpportunityStageConfig(targetStage);

  const isLost =
    targetStage === "closed_lost";

  const isWon =
    targetStage === "closed_won";

  const isClosing = isLost || isWon;

  const validTransition =
    opportunity.stage !== targetStage &&
    canTransitionOpportunity(
      opportunity.stage,
      targetStage
    );

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving || !validTransition) {
      return;
    }

    setValidationError("");

    if (isLost) {
      const reason = lossReason.trim();

      if (!reason) {
        setValidationError(
          "Please provide a reason for losing this opportunity."
        );
        return;
      }

      if (reason.length > 5000) {
        setValidationError(
          "Loss reason cannot exceed 5000 characters."
        );
        return;
      }

      await onConfirm({
        stage: "closed_lost",
        loss_reason: reason,
      });

      return;
    }

    await onConfirm({
      stage: targetStage,
    });
  }

  return (
    <div
      className="os-overlay"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <section
        className="os-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="os-title"
        onClick={(event) =>
          event.stopPropagation()
        }
      >
        <header className="os-header">
          <div>
            <h2 id="os-title">
              {isWon
                ? "Close Opportunity as Won"
                : isLost
                  ? "Close Opportunity as Lost"
                  : "Change Sales Stage"}
            </h2>

            <p>{opportunity.title}</p>
          </div>

          <button
            type="button"
            className="os-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={22} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="os-body">
            <div className="os-transition">
              <div
                className="os-stage"
                style={{
                  background:
                    currentConfig.background,
                  color: currentConfig.color,
                }}
              >
                <small>Current stage</small>
                <strong>
                  {currentConfig.label}
                </strong>
                <span>
                  {currentConfig.probability}%
                </span>
              </div>

              <ArrowRight size={24} />

              <div
                className="os-stage"
                style={{
                  background:
                    targetConfig.background,
                  color: targetConfig.color,
                }}
              >
                <small>New stage</small>
                <strong>
                  {targetConfig.label}
                </strong>
                <span>
                  {targetConfig.probability}%
                </span>
              </div>
            </div>

            {isClosing && (
              <div className="os-warning">
                <AlertCircle size={20} />

                <span>
                  This action permanently closes
                  the opportunity. Once closed,
                  it cannot be edited or moved
                  to another sales stage.
                </span>
              </div>
            )}

            {isWon && (
              <div className="os-won">
                <CheckCircle size={20} />

                <span>
                  The opportunity will be recorded
                  as successfully won. Its value
                  will be included in closed-won
                  revenue statistics. Then use Customer Success to link or create the account.
                </span>
              </div>
            )}

            {isLost && (
              <div className="os-field">
                <label htmlFor="os-loss-reason">
                  Loss Reason *
                </label>

                <textarea
                  id="os-loss-reason"
                  rows={4}
                  maxLength={5000}
                  value={lossReason}
                  disabled={saving}
                  placeholder="Explain why the opportunity was lost..."
                  onChange={(event) => {
                    setLossReason(
                      event.target.value
                    );

                    setValidationError("");
                  }}
                />

                <small>
                  {lossReason.length}/5000
                </small>
              </div>
            )}

            {!validTransition && (
              <div
                className="os-error"
                role="alert"
              >
                This stage transition is not
                permitted.
              </div>
            )}

            {(validationError || error) && (
              <div
                className="os-error"
                role="alert"
              >
                {validationError || error}
              </div>
            )}
          </div>

          <footer className="os-footer">
            <button
              type="button"
              className="os-cancel"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={
                `os-confirm ${
                  isLost
                    ? "os-confirm-lost"
                    : isWon
                      ? "os-confirm-won"
                      : ""
                }`
              }
              disabled={
                saving || !validTransition
              }
            >
              {saving ? (
                <>
                  <LoaderCircle
                    size={17}
                    className="os-spinner"
                  />
                  Updating...
                </>
              ) : isWon ? (
                "Confirm Won"
              ) : isLost ? (
                "Confirm Lost"
              ) : (
                "Confirm Stage Change"
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
