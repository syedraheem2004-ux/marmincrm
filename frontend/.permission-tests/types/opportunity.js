"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPPORTUNITY_SALES_ROLES = exports.OPPORTUNITY_MANAGER_ROLES = exports.CLOSED_OPPORTUNITY_STAGES = exports.OPEN_OPPORTUNITY_STAGES = exports.ALLOWED_STAGE_TRANSITIONS = exports.OPPORTUNITY_CURRENCIES = exports.OPPORTUNITY_STAGES = exports.STAGE_PROBABILITIES = void 0;
exports.isOpportunityClosed = isOpportunityClosed;
exports.canTransitionOpportunity = canTransitionOpportunity;
exports.getOpportunityStageConfig = getOpportunityStageConfig;
exports.canCreateOpportunity = canCreateOpportunity;
exports.canEditOpportunity = canEditOpportunity;
exports.canAssignOpportunityOwner = canAssignOpportunityOwner;
// Fixed sales stage probabilities
exports.STAGE_PROBABILITIES = {
    discovery: 10,
    proposal: 40,
    negotiation: 70,
    closed_won: 100,
    closed_lost: 0,
};
// Kanban column configuration
exports.OPPORTUNITY_STAGES = [
    {
        value: "discovery",
        label: "Discovery",
        probability: 10,
        color: "#2563eb",
        background: "#eff6ff",
        isClosed: false,
    },
    {
        value: "proposal",
        label: "Proposal",
        probability: 40,
        color: "#9333ea",
        background: "#faf5ff",
        isClosed: false,
    },
    {
        value: "negotiation",
        label: "Negotiation",
        probability: 70,
        color: "#d97706",
        background: "#fffbeb",
        isClosed: false,
    },
    {
        value: "closed_won",
        label: "Closed Won",
        probability: 100,
        color: "#16a34a",
        background: "#f0fdf4",
        isClosed: true,
    },
    {
        value: "closed_lost",
        label: "Closed Lost",
        probability: 0,
        color: "#dc2626",
        background: "#fef2f2",
        isClosed: true,
    },
];
// Supported currencies
exports.OPPORTUNITY_CURRENCIES = [
    { value: "USD", label: "USD - US Dollar" },
    { value: "AED", label: "AED - UAE Dirham" },
    { value: "SAR", label: "SAR - Saudi Riyal" },
    { value: "OMR", label: "OMR - Omani Rial" },
    { value: "BHD", label: "BHD - Bahraini Dinar" },
    { value: "QAR", label: "QAR - Qatari Riyal" },
    { value: "KWD", label: "KWD - Kuwaiti Dinar" },
    { value: "INR", label: "INR - Indian Rupee" },
    { value: "EUR", label: "EUR - Euro" },
    { value: "GBP", label: "GBP - British Pound" },
];
// Allowed stage transitions
exports.ALLOWED_STAGE_TRANSITIONS = {
    discovery: ["proposal", "closed_lost"],
    proposal: [
        "discovery",
        "negotiation",
        "closed_lost",
    ],
    negotiation: [
        "proposal",
        "closed_won",
        "closed_lost",
    ],
    closed_won: [],
    closed_lost: [],
};
// Open and closed stages
exports.OPEN_OPPORTUNITY_STAGES = [
    "discovery",
    "proposal",
    "negotiation",
];
exports.CLOSED_OPPORTUNITY_STAGES = [
    "closed_won",
    "closed_lost",
];
// Employee roles with sales permissions
exports.OPPORTUNITY_MANAGER_ROLES = [
    "Super Admin",
    "Sales Manager",
];
exports.OPPORTUNITY_SALES_ROLES = [
    "Super Admin",
    "Sales Manager",
    "Sales Executive",
];
// Check whether an opportunity is closed
function isOpportunityClosed(stage) {
    return exports.CLOSED_OPPORTUNITY_STAGES.includes(stage);
}
// Check whether a stage transition is permitted
function canTransitionOpportunity(currentStage, targetStage) {
    if (isOpportunityClosed(currentStage)) {
        return false;
    }
    if (currentStage === targetStage) {
        return true;
    }
    return exports.ALLOWED_STAGE_TRANSITIONS[currentStage].includes(targetStage);
}
// Get the configuration of a sales stage
function getOpportunityStageConfig(stage) {
    const config = exports.OPPORTUNITY_STAGES.find((item) => item.value === stage);
    if (!config) {
        throw new Error(`Invalid opportunity stage: ${stage}`);
    }
    return config;
}
// Check opportunity creation permissions
function canCreateOpportunity(role) {
    return exports.OPPORTUNITY_SALES_ROLES.includes(role);
}
// Check opportunity editing permissions
function canEditOpportunity(opportunity, userId, role) {
    if (isOpportunityClosed(opportunity.stage)) {
        return false;
    }
    if (exports.OPPORTUNITY_MANAGER_ROLES.includes(role)) {
        return true;
    }
    return (role === "Sales Executive" &&
        opportunity.owner_id === userId);
}
// Check opportunity ownership assignment permissions
function canAssignOpportunityOwner(role) {
    return exports.OPPORTUNITY_MANAGER_ROLES.includes(role);
}
