
from decimal import Decimal
from unittest.mock import MagicMock

from fastapi import HTTPException

from app.services.opportunity_service import (
    validate_stage_transition,
    round_money,
    get_opportunity_stats,
)


passed = 0
failed = 0


# ==========================================
# TEST HELPERS
# ==========================================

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


def expect_conflict(name, action):

    global passed, failed

    try:

        action()

        failed += 1

        print(f"[FAIL] {name}")
        print("       Invalid transition accepted")

    except HTTPException as error:

        if error.status_code == 409:

            passed += 1

            print(f"[PASS] {name}")

        else:

            failed += 1

            print(f"[FAIL] {name}")
            print(f"       {error.status_code}")

    except Exception as error:

        failed += 1

        print(f"[FAIL] {name}")
        print(f"       {error}")


# ==========================================
# STATISTICS TEST HELPERS
# ==========================================

def build_mock_database(rows):

    db = MagicMock()

    db.execute.return_value.all.return_value = rows

    return db


def verify_empty_statistics():

    db = build_mock_database([])

    stats = get_opportunity_stats(db)

    assert stats.total_opportunities == 0
    assert stats.open_opportunities == 0
    assert stats.win_rate == 0
    assert stats.revenue_by_currency == []


def verify_pipeline_statistics():

    db = build_mock_database([
        (
            "discovery",
            "USD",
            1,
            Decimal("30000.00"),
        ),
        (
            "proposal",
            "USD",
            1,
            Decimal("50000.00"),
        ),
        (
            "negotiation",
            "USD",
            1,
            Decimal("80000.00"),
        ),
        (
            "closed_won",
            "USD",
            1,
            Decimal("20000.00"),
        ),
    ])

    stats = get_opportunity_stats(db)

    assert stats.total_opportunities == 4
    assert stats.open_opportunities == 3
    assert stats.discovery == 1
    assert stats.proposal == 1
    assert stats.negotiation == 1
    assert stats.closed_won == 1
    assert stats.closed_lost == 0
    assert stats.win_rate == 100

    revenue = stats.revenue_by_currency[0]

    assert revenue.total_pipeline_value == Decimal(
        "160000.00"
    )

    assert revenue.weighted_pipeline_value == Decimal(
        "79000.00"
    )

    assert revenue.closed_won_value == Decimal(
        "20000.00"
    )

    assert revenue.closed_lost_value == Decimal(
        "0.00"
    )


def verify_multiple_currencies():

    db = build_mock_database([
        (
            "proposal",
            "USD",
            1,
            Decimal("50000.00"),
        ),
        (
            "negotiation",
            "AED",
            1,
            Decimal("100000.00"),
        ),
    ])

    stats = get_opportunity_stats(db)

    assert stats.total_opportunities == 2

    assert len(stats.revenue_by_currency) == 2

    revenue = {
        item.currency.value: item
        for item in stats.revenue_by_currency
    }

    assert revenue[
        "USD"
    ].weighted_pipeline_value == Decimal("20000.00")

    assert revenue[
        "AED"
    ].weighted_pipeline_value == Decimal("70000.00")


def verify_win_rate():

    db = build_mock_database([
        (
            "closed_won",
            "USD",
            3,
            Decimal("90000.00"),
        ),
        (
            "closed_lost",
            "USD",
            1,
            Decimal("30000.00"),
        ),
        (
            "discovery",
            "USD",
            2,
            Decimal("50000.00"),
        ),
    ])

    stats = get_opportunity_stats(db)

    assert stats.total_opportunities == 6
    assert stats.open_opportunities == 2
    assert stats.win_rate == 75.0


def verify_closed_deals_excluded():

    db = build_mock_database([
        (
            "closed_won",
            "USD",
            1,
            Decimal("50000.00"),
        ),
        (
            "closed_lost",
            "USD",
            1,
            Decimal("20000.00"),
        ),
    ])

    stats = get_opportunity_stats(db)

    revenue = stats.revenue_by_currency[0]

    assert stats.open_opportunities == 0

    assert revenue.total_pipeline_value == Decimal(
        "0.00"
    )

    assert revenue.weighted_pipeline_value == Decimal(
        "0.00"
    )

    assert revenue.closed_won_value == Decimal(
        "50000.00"
    )

    assert revenue.closed_lost_value == Decimal(
        "20000.00"
    )


def verify_money_rounding():

    assert round_money(
        Decimal("10.125")
    ) == Decimal("10.13")

    assert round_money(
        Decimal("10.124")
    ) == Decimal("10.12")


def verify_aggregate_rounding():

    db = build_mock_database([
        (
            "discovery",
            "USD",
            2,
            Decimal("0.10"),
        ),
    ])

    stats = get_opportunity_stats(db)

    revenue = stats.revenue_by_currency[0]

    assert revenue.weighted_pipeline_value == Decimal(
        "0.01"
    )


# ==========================================
# RUN TESTS
# ==========================================

def main():

    print("=" * 60)
    print("MARMIN CONNECT - OPPORTUNITY SERVICE TESTS")
    print("=" * 60)

    valid_transitions = [
        ("discovery", "proposal"),
        ("proposal", "negotiation"),
        ("negotiation", "closed_won"),
        ("discovery", "closed_lost"),
        ("proposal", "closed_lost"),
        ("negotiation", "closed_lost"),
        ("proposal", "discovery"),
        ("negotiation", "proposal"),
        ("discovery", "discovery"),
    ]

    for index, (current, target) in enumerate(
        valid_transitions,
        start=1,
    ):

        expect_valid(
            f"{index:02d} - {current} -> {target}",
            lambda c=current, t=target: (
                validate_stage_transition(c, t)
            ),
        )

    invalid_transitions = [
        ("discovery", "negotiation"),
        ("discovery", "closed_won"),
        ("proposal", "closed_won"),
        ("negotiation", "discovery"),
        ("closed_won", "discovery"),
        ("closed_lost", "proposal"),
        ("closed_won", "closed_lost"),
        ("closed_lost", "closed_won"),
        ("closed_won", "closed_won"),
        ("discovery", "invalid_stage"),
    ]

    for index, (current, target) in enumerate(
        invalid_transitions,
        start=10,
    ):

        expect_conflict(
            f"{index:02d} - Reject {current} -> {target}",
            lambda c=current, t=target: (
                validate_stage_transition(c, t)
            ),
        )

    expect_valid(
        "20 - Empty pipeline statistics",
        verify_empty_statistics,
    )

    expect_valid(
        "21 - Pipeline and weighted revenue",
        verify_pipeline_statistics,
    )

    expect_valid(
        "22 - Separate currency forecasts",
        verify_multiple_currencies,
    )

    expect_valid(
        "23 - Win rate calculation",
        verify_win_rate,
    )

    expect_valid(
        "24 - Closed deals excluded from pipeline",
        verify_closed_deals_excluded,
    )

    expect_valid(
        "25 - Decimal monetary rounding",
        verify_money_rounding,
    )

    expect_valid(
        "26 - Aggregate forecast rounding",
        verify_aggregate_rounding,
    )

    print("=" * 60)

    print(f"Total tests : {passed + failed}")
    print(f"Passed      : {passed}")
    print(f"Failed      : {failed}")

    print("=" * 60)

    if failed:

        print("OPPORTUNITY SERVICE TESTS FAILED")

        raise SystemExit(1)

    print("ALL OPPORTUNITY SERVICE TESTS PASSED")


if __name__ == "__main__":

    main()
