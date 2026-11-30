from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from app.core.errors import AppError

_TWO_DP = Decimal("0.01")
_HUNDRED = Decimal("100.00")


@dataclass(frozen=True, slots=True)
class QuoteSummary:
    base_cost_total: Decimal
    list_price_total: Decimal
    discount_pct: Decimal
    quoted_total: Decimal
    margin_pct: Decimal
    requires_approval: bool


def calculate_quote_summary(
    *,
    base_cost_total: Decimal,
    discount_pct: Decimal = Decimal("0.00"),
    target_margin_pct: Decimal = Decimal("20.00"),
) -> QuoteSummary:
    cost = Decimal(base_cost_total)
    discount = Decimal(discount_pct)
    target_margin = Decimal(target_margin_pct)

    if cost < Decimal("0.00"):
        raise AppError(
            code="QUOTE_INVALID_COST",
            message="Base cost must be non-negative.",
            status_code=400,
        )
    if discount < Decimal("0.00") or discount > _HUNDRED:
        raise AppError(
            code="QUOTE_INVALID_DISCOUNT",
            message="Discount percentage must be between 0 and 100.",
            status_code=400,
        )
    if target_margin >= _HUNDRED or target_margin < Decimal("0.00"):
        raise AppError(
            code="QUOTE_INVALID_TARGET_MARGIN",
            message="Target margin percentage must be between 0 and 99.99.",
            status_code=400,
        )

    margin_divisor = Decimal("1.00") - (target_margin / _HUNDRED)
    list_price = (cost / margin_divisor).quantize(_TWO_DP, rounding=ROUND_HALF_UP)
    discount_multiplier = Decimal("1.00") - (discount / _HUNDRED)
    quoted_total = (list_price * discount_multiplier).quantize(_TWO_DP, rounding=ROUND_HALF_UP)

    if quoted_total <= Decimal("0.00"):
        margin_pct = Decimal("-100.00")
    else:
        raw_margin = ((quoted_total - cost) / quoted_total) * _HUNDRED
        margin_pct = raw_margin.quantize(_TWO_DP, rounding=ROUND_HALF_UP)

    requires_approval = margin_pct < target_margin
    return QuoteSummary(
        base_cost_total=cost.quantize(_TWO_DP, rounding=ROUND_HALF_UP),
        list_price_total=list_price,
        discount_pct=discount.quantize(_TWO_DP, rounding=ROUND_HALF_UP),
        quoted_total=quoted_total,
        margin_pct=margin_pct,
        requires_approval=requires_approval,
    )
