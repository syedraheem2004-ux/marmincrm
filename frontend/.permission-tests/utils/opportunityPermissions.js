"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CRM_ROLES = void 0;
exports.isRecognizedRole = isRecognizedRole;
exports.getOpportunityPermissions = getOpportunityPermissions;
exports.canMoveOpportunityToStage = canMoveOpportunityToStage;
exports.canCreateSalesOpportunity = canCreateSalesOpportunity;
const opportunity_1 = require("../types/opportunity");
exports.CRM_ROLES = [
    "Super Admin",
    "Sales Manager",
    "Sales Executive",
    "Account Manager",
    "Implementation Engineer",
    "Support Engineer",
    "Management",
];
function isRecognizedRole(role) {
    return exports.CRM_ROLES.some((item) => item === role);
}
function getOpportunityPermissions(opportunity, context) {
    const { userId, userRole } = context;
    const validUser = Number.isInteger(userId) &&
        userId > 0 &&
        isRecognizedRole(userRole);
    const closed = (0, opportunity_1.isOpportunityClosed)(opportunity.stage);
    const isOwner = validUser &&
        opportunity.owner_id === userId;
    const canEdit = validUser &&
        (0, opportunity_1.canEditOpportunity)(opportunity, userId, userRole);
    const allowedStages = canEdit
        ? opportunity_1.ALLOWED_STAGE_TRANSITIONS[opportunity.stage]
        : [];
    let restrictionReason = null;
    if (!validUser) {
        restrictionReason =
            "Authentication or role is invalid.";
    }
    else if (closed) {
        restrictionReason =
            "Closed opportunities cannot be modified.";
    }
    else if (userRole === "Sales Executive" &&
        !isOwner) {
        restrictionReason =
            "You can only modify your own opportunities.";
    }
    else if (!canEdit) {
        restrictionReason =
            "Your role has read-only access.";
    }
    return {
        canView: validUser,
        canCreate: validUser &&
            (0, opportunity_1.canCreateOpportunity)(userRole),
        canEdit,
        canMoveStage: canEdit &&
            allowedStages.length > 0,
        canAssignOwner: canEdit &&
            (0, opportunity_1.canAssignOpportunityOwner)(userRole),
        isClosed: closed,
        isOwner,
        isReadOnly: !canEdit,
        allowedStages,
        restrictionReason,
    };
}
function canMoveOpportunityToStage(opportunity, targetStage, context) {
    const permissions = getOpportunityPermissions(opportunity, context);
    return (permissions.canMoveStage &&
        opportunity.stage !== targetStage &&
        (0, opportunity_1.canTransitionOpportunity)(opportunity.stage, targetStage));
}
function canCreateSalesOpportunity(context) {
    return (Number.isInteger(context.userId) &&
        context.userId > 0 &&
        isRecognizedRole(context.userRole) &&
        (0, opportunity_1.canCreateOpportunity)(context.userRole));
}
