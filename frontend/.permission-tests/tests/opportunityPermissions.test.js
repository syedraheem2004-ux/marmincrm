"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const opportunityPermissions_1 = require("../utils/opportunityPermissions");
let passed = 0;
let failed = 0;
function test(name, condition) {
    if (condition) {
        passed++;
        console.log(`PASS: ${name}`);
    }
    else {
        failed++;
        console.error(`FAIL: ${name}`);
    }
}
const opportunity = {
    id: 1,
    lead_id: 1,
    owner_id: 2,
    title: "Test ERP Integration",
    description: "Permission testing",
    stage: "negotiation",
    estimated_value: "75000.00",
    currency: "USD",
    probability: 70,
    expected_close_date: "2027-04-15",
    actual_close_date: null,
    loss_reason: null,
    notes: null,
    created_at: "2026-12-25T10:00:00Z",
    updated_at: "2026-12-25T10:00:00Z",
};
console.log("\nOPPORTUNITY PERMISSION TESTS\n");
for (const role of opportunityPermissions_1.CRM_ROLES) {
    const manager = role === "Super Admin" ||
        role === "Sales Manager";
    const salesExecutive = role === "Sales Executive";
    const ownPermissions = (0, opportunityPermissions_1.getOpportunityPermissions)(opportunity, {
        userId: 2,
        userRole: role,
    });
    const otherPermissions = (0, opportunityPermissions_1.getOpportunityPermissions)(opportunity, {
        userId: 99,
        userRole: role,
    });
    test(`${role}: can view opportunities`, ownPermissions.canView);
    test(`${role}: create permission`, ownPermissions.canCreate ===
        (manager || salesExecutive));
    test(`${role}: edit own opportunity`, ownPermissions.canEdit ===
        (manager || salesExecutive));
    test(`${role}: edit another owner's opportunity`, otherPermissions.canEdit === manager);
    test(`${role}: move own opportunity`, ownPermissions.canMoveStage ===
        (manager || salesExecutive));
    test(`${role}: move another owner's opportunity`, otherPermissions.canMoveStage === manager);
    test(`${role}: assign opportunity owner`, ownPermissions.canAssignOwner === manager);
    const closedStages = [
        "closed_won",
        "closed_lost",
    ];
    for (const stage of closedStages) {
        const closedOpportunity = {
            ...opportunity,
            stage,
            probability: stage === "closed_won" ? 100 : 0,
            actual_close_date: "2026-12-25",
            loss_reason: stage === "closed_lost"
                ? "Test loss reason"
                : null,
        };
        const permissions = (0, opportunityPermissions_1.getOpportunityPermissions)(closedOpportunity, {
            userId: 2,
            userRole: role,
        });
        test(`${role}: ${stage} cannot be edited`, !permissions.canEdit);
        test(`${role}: ${stage} cannot be moved`, !permissions.canMoveStage);
        test(`${role}: ${stage} cannot be reassigned`, !permissions.canAssignOwner);
    }
}
const admin = {
    userId: 1,
    userRole: "Super Admin",
};
const salesOwner = {
    userId: 2,
    userRole: "Sales Executive",
};
const otherSalesExecutive = {
    userId: 99,
    userRole: "Sales Executive",
};
test("Admin: negotiation to closed won", (0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "closed_won", admin));
test("Admin: negotiation to closed lost", (0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "closed_lost", admin));
test("Admin: negotiation to proposal", (0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "proposal", admin));
test("Admin: negotiation to discovery blocked", !(0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "discovery", admin));
test("Same-stage movement blocked", !(0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "negotiation", admin));
test("Sales Executive: own stage movement", (0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "closed_won", salesOwner));
test("Sales Executive: another owner's movement blocked", !(0, opportunityPermissions_1.canMoveOpportunityToStage)(opportunity, "closed_won", otherSalesExecutive));
test("Unknown role cannot create", !(0, opportunityPermissions_1.canCreateSalesOpportunity)({
    userId: 1,
    userRole: "Unknown Role",
}));
test("Invalid user ID cannot create", !(0, opportunityPermissions_1.canCreateSalesOpportunity)({
    userId: 0,
    userRole: "Super Admin",
}));
test("Negative user ID cannot create", !(0, opportunityPermissions_1.canCreateSalesOpportunity)({
    userId: -1,
    userRole: "Super Admin",
}));
test("Unknown role cannot view", !(0, opportunityPermissions_1.getOpportunityPermissions)(opportunity, {
    userId: 1,
    userRole: "Unknown Role",
}).canView);
test("Invalid user cannot edit", !(0, opportunityPermissions_1.getOpportunityPermissions)(opportunity, {
    userId: 0,
    userRole: "Super Admin",
}).canEdit);
console.log("\n----------------------------");
console.log(`Total tests: ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log("----------------------------");
if (failed > 0) {
    throw new Error(`${failed} permission tests failed.`);
}
console.log("ALL PERMISSION TESTS PASSED");
