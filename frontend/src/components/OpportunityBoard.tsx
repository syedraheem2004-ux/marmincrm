
import { useRef, useState } from "react";

import type { DragEvent } from "react";

import {
  Inbox,
  GripVertical,
  AlertCircle,
  ArrowRightLeft,
  ShieldCheck,
  Lock,
} from "lucide-react";

import OpportunityCard from "./OpportunityCard";
import OpportunityStageDialog from "./OpportunityStageDialog";

import type {
  Opportunity,
  OpportunityStage,
  OpportunityStageUpdate,
} from "../types/opportunity";

import {
  OPPORTUNITY_STAGES,
  getOpportunityStageConfig,
} from "../types/opportunity";

import {
  getOpportunityPermissions,
  canMoveOpportunityToStage,
  canCreateSalesOpportunity,
  isRecognizedRole,
} from "../utils/opportunityPermissions";

import {
  updateOpportunityStage,
  getOpportunityErrorMessage,
  isOpportunityAuthenticationError,
} from "../services/opportunityService";

import "./OpportunityStage.css";

interface OpportunityBoardProps {
  token: string;
  opportunities: Opportunity[];
  userId: number;
  userRole: string;
  companyNames?: Record<number, string>;
  ownerNames?: Record<number, string>;
  onView: (opportunity: Opportunity) => void;
  onEdit: (opportunity: Opportunity) => void;
  onStageChanged: (opportunity: Opportunity) => void;
  onUnauthorized?: () => void;
}

interface PendingMove {
  opportunity: Opportunity;
  targetStage: OpportunityStage;
}

export default function OpportunityBoard({
  token,
  opportunities,
  userId,
  userRole,
  companyNames = {},
  ownerNames = {},
  onView,
  onEdit,
  onStageChanged,
  onUnauthorized,
}: OpportunityBoardProps) {
  const [draggedId, setDraggedId] =
    useState<number | null>(null);

  const [hoveredStage, setHoveredStage] =
    useState<OpportunityStage | null>(null);

  const [pendingMove, setPendingMove] =
    useState<PendingMove | null>(null);

  const [saving, setSaving] =
    useState(false);

  const [boardError, setBoardError] =
    useState("");

  const [dialogError, setDialogError] =
    useState("");

  const savingRef = useRef(false);

  const context = {
    userId,
    userRole,
  };

  const validUser =
    Number.isInteger(userId) &&
    userId > 0 &&
    isRecognizedRole(userRole);

  const salesAccess =
    canCreateSalesOpportunity(context);

  const interactionLocked =
    saving || pendingMove !== null;

  const draggedOpportunity =
    opportunities.find(
      (item) => item.id === draggedId
    );

  function resetDrag() {
    setDraggedId(null);
    setHoveredStage(null);
  }

  function canMove(
    opportunity: Opportunity,
    targetStage: OpportunityStage
  ): boolean {
    return canMoveOpportunityToStage(
      opportunity,
      targetStage,
      context
    );
  }

  function requestMove(
    opportunity: Opportunity,
    targetStage: OpportunityStage
  ) {
    if (interactionLocked || savingRef.current) {
      return;
    }

    const latestOpportunity =
      opportunities.find(
        (item) => item.id === opportunity.id
      );

    if (!latestOpportunity) {
      setBoardError(
        "Opportunity is no longer available."
      );
      return;
    }

    if (
      !canMove(
        latestOpportunity,
        targetStage
      )
    ) {
      setBoardError(
        "You do not have permission to move this opportunity to the selected stage."
      );
      return;
    }

    setBoardError("");
    setDialogError("");

    setPendingMove({
      opportunity: latestOpportunity,
      targetStage,
    });
  }

  function handleDragStart(
    event: DragEvent<HTMLElement>,
    opportunity: Opportunity
  ) {
    const permissions =
      getOpportunityPermissions(
        opportunity,
        context
      );

    if (
      interactionLocked ||
      !permissions.canMoveStage
    ) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.effectAllowed = "move";

    event.dataTransfer.setData(
      "text/plain",
      String(opportunity.id)
    );

    setBoardError("");
    setDraggedId(opportunity.id);
  }

  function handleDragOver(
    event: DragEvent<HTMLElement>,
    stage: OpportunityStage
  ) {
    if (
      !draggedOpportunity ||
      interactionLocked
    ) {
      return;
    }

    event.preventDefault();

    const allowed = canMove(
      draggedOpportunity,
      stage
    );

    event.dataTransfer.dropEffect =
      allowed ? "move" : "none";

    setHoveredStage(stage);
  }

  function handleDragLeave(
    event: DragEvent<HTMLElement>
  ) {
    const relatedTarget =
      event.relatedTarget;

    if (
      relatedTarget instanceof Node &&
      event.currentTarget.contains(
        relatedTarget
      )
    ) {
      return;
    }

    setHoveredStage(null);
  }

  function handleDrop(
    event: DragEvent<HTMLElement>,
    targetStage: OpportunityStage
  ) {
    event.preventDefault();

    const opportunity =
      draggedOpportunity;

      
    resetDrag();

    if (
      !opportunity ||
      interactionLocked
    ) {
      return;
    }

    if (
      opportunity.stage === targetStage
    ) {
      return;
    }

    requestMove(
      opportunity,
      targetStage
    );
  }

  function closeDialog() {
    if (savingRef.current) {
      return;
    }

    setPendingMove(null);
    setDialogError("");
  }

  async function confirmStageChange(
    data: OpportunityStageUpdate
  ): Promise<void> {
    if (
      !pendingMove ||
      savingRef.current
    ) {
      return;
    }

    const latestOpportunity =
      opportunities.find(
        (item) =>
          item.id ===
          pendingMove.opportunity.id
      );

    if (!latestOpportunity) {
      setDialogError(
        "Opportunity is no longer available. Close this dialog and refresh the board."
      );
      return;
    }

    if (
      latestOpportunity.stage !==
      pendingMove.opportunity.stage
    ) {
      setDialogError(
        "The opportunity stage has changed. Close this dialog and try again."
      );
      return;
    }

    if (
      data.stage !==
      pendingMove.targetStage
    ) {
      setDialogError(
        "The selected stage is invalid."
      );
      return;
    }

    if (
      !canMove(
        latestOpportunity,
        data.stage
      )
    ) {
      setDialogError(
        "You no longer have permission to perform this stage change."
      );
      return;
    }

    if (
      data.stage === "closed_lost" &&
      !data.loss_reason.trim()
    ) {
      setDialogError(
        "A loss reason is required."
      );
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setDialogError("");

    let updated: Opportunity;

    try {
      updated =
        await updateOpportunityStage(
          token,
          latestOpportunity.id,
          data
        );
    } catch (error) {
      setDialogError(
        getOpportunityErrorMessage(error)
      );

      if (
        isOpportunityAuthenticationError(
          error
        )
      ) {
        onUnauthorized?.();
      }

      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }

    setPendingMove(null);
    setDialogError("");
    setBoardError("");

    onStageChanged(updated);
  }

  function handleView(
    opportunity: Opportunity
  ) {
    if (interactionLocked) {
      return;
    }

    const permissions =
      getOpportunityPermissions(
        opportunity,
        context
      );

    if (permissions.canView) {
      onView(opportunity);
    }
  }

  function handleEdit(
    opportunity: Opportunity
  ) {
    if (interactionLocked) {
      return;
    }

    const latestOpportunity =
      opportunities.find(
        (item) => item.id === opportunity.id
      );

    if (!latestOpportunity) {
      return;
    }

    const permissions =
      getOpportunityPermissions(
        latestOpportunity,
        context
      );

    if (permissions.canEdit) {
      onEdit(latestOpportunity);
    } else {
      setBoardError(
        permissions.restrictionReason ||
        "Editing is not permitted."
      );
    }
  }

  if (!validUser) {
    return (
      <div className="sp-board-notice">
        <Lock size={20} />

        <span>
          Access restricted. Please log in
          with a valid CRM account.
        </span>
      </div>
    );
  }

  return (
    <>
      <div className="sp-board-notice">
        {salesAccess ? (
          <ArrowRightLeft size={18} />
        ) : (
          <ShieldCheck size={18} />
        )}

        <span>
          {salesAccess
            ? "Drag permitted opportunities between stages or use the stage dropdown."
            : "Read-only access. Your role can view opportunities but cannot modify them."}
        </span>
      </div>

      {boardError && (
        <div
          className="sp-board-error"
          role="alert"
        >
          <AlertCircle size={18} />

          <span>{boardError}</span>

          <button
            type="button"
            onClick={() => setBoardError("")}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <div className="sp-board">
        {OPPORTUNITY_STAGES.map((stage) => {
          const stageOpportunities =
            opportunities.filter(
              (item) =>
                item.stage === stage.value
            );

          const validDestination =
            draggedOpportunity
              ? canMove(
                  draggedOpportunity,
                  stage.value
                )
              : false;

          const isHovered =
            hoveredStage === stage.value;

          const showInvalidDestination =
            Boolean(draggedOpportunity) &&
            isHovered &&
            !validDestination;

          return (
            <section
              key={stage.value}
              className="sp-column"
              onDragOver={(event) =>
                handleDragOver(
                  event,
                  stage.value
                )
              }
              onDragLeave={handleDragLeave}
              onDrop={(event) =>
                handleDrop(
                  event,
                  stage.value
                )
              }
              style={{
                outline:
                  showInvalidDestination
                    ? "2px solid #dc2626"
                    : validDestination
                      ? isHovered
                        ? "2px solid #16a34a"
                        : "2px dashed #86efac"
                      : undefined,
                outlineOffset: "-2px",
              }}
            >
              <div
                className="sp-column-accent"
                style={{
                  background: stage.color,
                }}
              />

              <div className="sp-column-header">
                <div className="sp-column-title">
                  <span>{stage.label}</span>

                  {stage.isClosed && (
                    <Lock size={13} />
                  )}
                </div>

                <span className="sp-column-count">
                  {stageOpportunities.length}
                </span>
              </div>

              <div className="sp-column-body">
                {stageOpportunities.length ===
                  0 && (
                  <div className="sp-column-empty">
                    <Inbox size={25} />

                    <span>
                      No opportunities
                    </span>
                  </div>
                )}

                {stageOpportunities.map(
                  (opportunity) => {
                    const permissions =
                      getOpportunityPermissions(
                        opportunity,
                        context
                      );

                    return (
                      <div
                        key={opportunity.id}
                        className="sp-board-card-wrapper"
                        style={{
                          opacity:
                            draggedId ===
                            opportunity.id
                              ? 0.5
                              : 1,
                        }}
                      >
                        {permissions.canMoveStage && (
                          <div className="sp-card-stage-controls">
                            <div
                              className="sp-drag-handle"
                              draggable={
                                !interactionLocked
                              }
                              onDragStart={(
                                event
                              ) =>
                                handleDragStart(
                                  event,
                                  opportunity
                                )
                              }
                              onDragEnd={
                                resetDrag
                              }
                              title="Drag to an allowed stage"
                            >
                              <GripVertical
                                size={17}
                              />

                              <span>Drag</span>
                            </div>

                            <select
                              value=""
                              disabled={
                                interactionLocked
                              }
                              aria-label={
                                `Move ${opportunity.title} to another stage`
                              }
                              onChange={(
                                event
                              ) => {
                                const target =
                                  event.target
                                    .value as OpportunityStage;

                                if (target) {
                                  requestMove(
                                    opportunity,
                                    target
                                  );
                                }
                              }}
                            >
                              <option value="">
                                Move to stage
                              </option>

                              {permissions.allowedStages.map(
                                (target) => (
                                  <option
                                    key={target}
                                    value={target}
                                  >
                                    {
                                      getOpportunityStageConfig(
                                        target
                                      ).label
                                    }
                                  </option>
                                )
                              )}
                            </select>
                          </div>
                        )}

                        <OpportunityCard
                          opportunity={
                            opportunity
                          }
                          userId={userId}
                          userRole={userRole}
                          companyName={
                            companyNames[
                              opportunity.lead_id
                            ]
                          }
                          ownerName={
                            ownerNames[
                              opportunity.owner_id
                            ]
                          }
                          onView={handleView}
                          onEdit={handleEdit}
                        />
                      </div>
                    );
                  }
                )}
              </div>
            </section>
          );
        })}
      </div>

      {pendingMove && (
        <OpportunityStageDialog
          opportunity={
            pendingMove.opportunity
          }
          targetStage={
            pendingMove.targetStage
          }
          saving={saving}
          error={dialogError}
          onClose={closeDialog}
          onConfirm={confirmStageChange}
        />
      )}
    </>
  );
}
