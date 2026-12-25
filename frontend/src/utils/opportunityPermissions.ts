
import type {
  Opportunity,
  OpportunityStage,
} from "../types/opportunity";

import {
  canCreateOpportunity,
  canEditOpportunity,
  canAssignOpportunityOwner,
  canTransitionOpportunity,
  isOpportunityClosed,
  ALLOWED_STAGE_TRANSITIONS,
} from "../types/opportunity";

export interface OpportunityPermissionContext {
  userId: number;
  userRole: string;
}

export interface OpportunityPermissions {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canMoveStage: boolean;
  canAssignOwner: boolean;
  isClosed: boolean;
  isOwner: boolean;
  isReadOnly: boolean;
  allowedStages: readonly OpportunityStage[];
  restrictionReason: string | null;
}

export const CRM_ROLES = [
  "Super Admin",
  "Sales Manager",
  "Sales Executive",
  "Account Manager",
  "Implementation Engineer",
  "Support Engineer",
  "Management",
] as const;

export function isRecognizedRole(
  role: string
): boolean {
  return CRM_ROLES.some(
    (item) => item === role
  );
}

export function getOpportunityPermissions(
  opportunity: Opportunity,
  context: OpportunityPermissionContext
): OpportunityPermissions {
  const { userId, userRole } = context;

  const validUser =
    Number.isInteger(userId) &&
    userId > 0 &&
    isRecognizedRole(userRole);

  const closed = isOpportunityClosed(
    opportunity.stage
  );

  const isOwner =
    validUser &&
    opportunity.owner_id === userId;

  const canEdit =
    validUser &&
    canEditOpportunity(
      opportunity,
      userId,
      userRole
    );

  const allowedStages = canEdit
    ? ALLOWED_STAGE_TRANSITIONS[
        opportunity.stage
      ]
    : [];

  let restrictionReason: string | null =
    null;

  if (!validUser) {
    restrictionReason =
      "Authentication or role is invalid.";
  } else if (closed) {
    restrictionReason =
      "Closed opportunities cannot be modified.";
  } else if (
    userRole === "Sales Executive" &&
    !isOwner
  ) {
    restrictionReason =
      "You can only modify your own opportunities.";
  } else if (!canEdit) {
    restrictionReason =
      "Your role has read-only access.";
  }

  return {
    canView: validUser,

    canCreate:
      validUser &&
      canCreateOpportunity(userRole),

    canEdit,

    canMoveStage:
      canEdit &&
      allowedStages.length > 0,

    canAssignOwner:
      canEdit &&
      canAssignOpportunityOwner(userRole),

    isClosed: closed,

    isOwner,

    isReadOnly: !canEdit,

    allowedStages,

    restrictionReason,
  };
}

export function canMoveOpportunityToStage(
  opportunity: Opportunity,
  targetStage: OpportunityStage,
  context: OpportunityPermissionContext
): boolean {
  const permissions =
    getOpportunityPermissions(
      opportunity,
      context
    );

  return (
    permissions.canMoveStage &&
    opportunity.stage !== targetStage &&
    canTransitionOpportunity(
      opportunity.stage,
      targetStage
    )
  );
}

export function canCreateSalesOpportunity(
  context: OpportunityPermissionContext
): boolean {
  return (
    Number.isInteger(context.userId) &&
    context.userId > 0 &&
    isRecognizedRole(context.userRole) &&
    canCreateOpportunity(context.userRole)
  );
}
