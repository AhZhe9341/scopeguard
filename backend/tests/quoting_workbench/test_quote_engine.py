from decimal import Decimal

import pytest

from app.core.errors import AppError
from app.modules.quoting_workbench.service import calculate_quote_summary


def test_calculate_quote_summary_standard_and_low_margin_trigger() -> None:
    healthy = calculate_quote_summary(
        base_cost_total=Decimal("10000.00"),
        discount_pct=Decimal("10.00"),
        target_margin_pct=Decimal("20.00"),
    )
    # List price = 10000 / (1 - 0.20) = 12500.00; after 10% discount = 11250.00
    assert healthy.quoted_total == Decimal("11250.00")
    # Margin = (11250 - 10000) / 11250 = 11.11% -> below 20% target -> requires approval
    assert healthy.requires_approval is True

    high_margin = calculate_quote_summary(
        base_cost_total=Decimal("8000.00"),
        discount_pct=Decimal("0.00"),
        target_margin_pct=Decimal("20.00"),
    )
    # List price = 8000 / 0.80 = 10000.00; margin = 2000 / 10000 = 20.00% -> no approval needed
    assert high_margin.quoted_total == Decimal("10000.00")
    assert high_margin.margin_pct == Decimal("20.00")
    assert high_margin.requires_approval is False


def test_calculate_quote_summary_rejects_invalid_discount() -> None:
    with pytest.raises(AppError) as exc_info:
        calculate_quote_summary(
            base_cost_total=Decimal("5000.00"),
            discount_pct=Decimal("120.00"),
        )
    assert exc_info.value.code == "QUOTE_INVALID_DISCOUNT"
    assert exc_info.value.status_code == 400
