
from datetime import date, timedelta
from decimal import Decimal

from pydantic import ValidationError

from app.schemas.opportunity import (
    OpportunityCreate,
    OpportunityUpdate,
    OpportunityStageUpdate,
    OpportunityStage,
    OpportunityCurrency,
    OpportunityStats,
    STAGE_PROBABILITIES,
)


passed = 0
failed = 0


def expect_valid(name, action):

    global passed, failed

    try:

        action()

        passed += 1

        print(f"[PASS] {name}")

    except Exception as error:

        failed += 1

        print(f"[FAIL] {name}")
        print(f"       {error}")


def expect_invalid(name, action):

    global passed, failed

    try:

        action()

        failed += 1

        print(f"[FAIL] {name}")
        print("       Invalid data was accepted")

    except ValidationError:

        passed += 1

        print(f"[PASS] {name}")

    except Exception as error:

        failed += 1

        print(f"[FAIL] {name}")
        print(f"       Unexpected error: {error}")


# ==========================================
# SAMPLE OPPORTUNITY DATA
# ==========================================

valid_data = {
    "lead_id": 1,
    "title": "Nova Industries ERP Integration",
    "description": "E-invoicing integration project",
    "estimated_value": "50000.00",
    "currency": "USD",
    "expected_close_date": (
        date.today() + timedelta(days=90)
    ),
    "notes": "Customer requested a product demo",
    "owner_id": 1,
}


def create_with(**changes):

    return OpportunityCreate(
        **{**valid_data, **changes}
    )


def verify_valid_creation():

    opportunity = create_with()

    assert opportunity.lead_id == 1

    assert opportunity.estimated_value == Decimal(
        "50000.00"
    )

    assert opportunity.currency == OpportunityCurrency.USD


def verify_currency_normalization():

    opportunity = create_with(currency=" aed ")

    assert opportunity.currency == OpportunityCurrency.AED


def verify_optional_text():

    opportunity = create_with(
        description="   ",
        notes="   ",
    )

    assert opportunity.description is None
    assert opportunity.notes is None


def verify_probabilities():

    assert STAGE_PROBABILITIES[
        OpportunityStage.DISCOVERY
    ] == 10

    assert STAGE_PROBABILITIES[
        OpportunityStage.PROPOSAL
    ] == 40

    assert STAGE_PROBABILITIES[
        OpportunityStage.NEGOTIATION
    ] == 70

    assert STAGE_PROBABILITIES[
        OpportunityStage.CLOSED_WON
    ] == 100

    assert STAGE_PROBABILITIES[
        OpportunityStage.CLOSED_LOST
    ] == 0


def verify_partial_update():

    update = OpportunityUpdate(
        estimated_value="75000.00"
    )

    assert update.model_dump(
        exclude_unset=True
    ) == {
        "estimated_value": Decimal("75000.00")
    }


def verify_clear_optional_field():

    update = OpportunityUpdate(notes=None)

    assert update.model_dump(
        exclude_unset=True
    ) == {"notes": None}


print("=" * 60)
print("MARMIN CONNECT - OPPORTUNITY SCHEMA TESTS")
print("=" * 60)


# ==========================================
# CREATION TESTS
# ==========================================

expect_valid(
    "01 - Valid opportunity creation",
    verify_valid_creation,
)

expect_valid(
    "02 - Currency normalization",
    verify_currency_normalization,
)

expect_valid(
    "03 - Blank optional text normalized to null",
    verify_optional_text,
)

expect_invalid(
    "04 - Negative deal value rejected",
    lambda: create_with(estimated_value="-5000"),
)

expect_invalid(
    "05 - Unsupported currency rejected",
    lambda: create_with(currency="XYZ"),
)

expect_invalid(
    "06 - Empty title rejected",
    lambda: create_with(title="   "),
)

expect_invalid(
    "07 - Invalid lead ID rejected",
    lambda: create_with(lead_id=0),
)

expect_invalid(
    "08 - Invalid owner ID rejected",
    lambda: create_with(owner_id=-1),
)

expect_invalid(
    "09 - Past expected close date rejected",
    lambda: create_with(
        expected_close_date=(
            date.today() - timedelta(days=1)
        )
    ),
)

expect_invalid(
    "10 - Excess decimal precision rejected",
    lambda: create_with(
        estimated_value="100.999"
    ),
)

expect_invalid(
    "11 - Oversized deal value rejected",
    lambda: create_with(
        estimated_value="10000000000000.00"
    ),
)

expect_invalid(
    "12 - Manual probability rejected",
    lambda: create_with(probability=100),
)

expect_invalid(
    "13 - Manual initial stage rejected",
    lambda: create_with(stage="closed_won"),
)

expect_invalid(
    "14 - Manual actual close date rejected",
    lambda: create_with(
        actual_close_date=date.today()
    ),
)


# ==========================================
# UPDATE TESTS
# ==========================================

expect_valid(
    "15 - Valid partial update",
    verify_partial_update,
)

expect_invalid(
    "16 - Empty update rejected",
    lambda: OpportunityUpdate(),
)

expect_invalid(
    "17 - Null title rejected",
    lambda: OpportunityUpdate(title=None),
)

expect_invalid(
    "18 - Null estimated value rejected",
    lambda: OpportunityUpdate(
        estimated_value=None
    ),
)

expect_invalid(
    "19 - Lead reassignment rejected",
    lambda: OpportunityUpdate(lead_id=2),
)

expect_valid(
    "20 - Optional field can be cleared",
    verify_clear_optional_field,
)


# ==========================================
# STAGE TRANSITION REQUEST TESTS
# ==========================================

expect_valid(
    "21 - Valid proposal stage request",
    lambda: OpportunityStageUpdate(
        stage="proposal"
    ),
)

expect_valid(
    "22 - Valid closed won request",
    lambda: OpportunityStageUpdate(
        stage="closed_won"
    ),
)

expect_valid(
    "23 - Closed lost with reason accepted",
    lambda: OpportunityStageUpdate(
        stage="closed_lost",
        loss_reason="Customer selected another vendor",
    ),
)

expect_invalid(
    "24 - Closed lost without reason rejected",
    lambda: OpportunityStageUpdate(
        stage="closed_lost"
    ),
)

expect_invalid(
    "25 - Blank loss reason rejected",
    lambda: OpportunityStageUpdate(
        stage="closed_lost",
        loss_reason="   ",
    ),
)

expect_invalid(
    "26 - Loss reason on closed won rejected",
    lambda: OpportunityStageUpdate(
        stage="closed_won",
        loss_reason="Invalid reason",
    ),
)

expect_invalid(
    "27 - Unknown stage rejected",
    lambda: OpportunityStageUpdate(
        stage="approved"
    ),
)

expect_valid(
    "28 - Stage probabilities verified",
    verify_probabilities,
)

expect_invalid(
    "29 - Non-finite deal value rejected",
    lambda: create_with(
        estimated_value="NaN"
    ),
)

expect_valid(
    "30 - Empty pipeline statistics accepted",
    lambda: OpportunityStats(
        total_opportunities=0,
        discovery=0,
        proposal=0,
        negotiation=0,
        closed_won=0,
        closed_lost=0,
        open_opportunities=0,
        win_rate=0,
        revenue_by_currency=[],
    ),
)


# ==========================================
# FINAL TEST RESULTS
# ==========================================

print("=" * 60)

print(f"Total tests : {passed + failed}")
print(f"Passed      : {passed}")
print(f"Failed      : {failed}")

print("=" * 60)

if failed:

    print("SCHEMA VALIDATION TESTS FAILED")

    raise SystemExit(1)

print("ALL OPPORTUNITY SCHEMA TESTS PASSED")
