export interface ScopeRiskSummaryInput {
  riskLevel: string;
  totalEffortDays: string;
  guardrailFlagCount: number;
}

const APPROVER_ROLES = new Set(["SALES_LEAD", "DELIVERY_LEAD", "ADMIN"]);

export function canApproveQuote(roles: ReadonlyArray<string> | null | undefined): boolean {
  if (!roles || roles.length === 0) {
    return false;
  }
  return roles.some((role) => APPROVER_ROLES.has(role.trim().toUpperCase()));
}

export function summarizeScopeRisk(input: ScopeRiskSummaryInput): string {
  const normalizedRisk = input.riskLevel.trim().toUpperCase() || "UNKNOWN";
  const effort = input.totalEffortDays.trim() || "0.00";
  const flagCount = Math.max(0, Math.trunc(input.guardrailFlagCount));
  return `${normalizedRisk} · ${effort}d · ${flagCount} guardrail flag(s)`;
}

export function formatCurrencyAmount(rawAmount: string | number, currency = "USD"): string {
  const parsed = typeof rawAmount === "number" ? rawAmount : Number(rawAmount);
  const safeValue = Number.isFinite(parsed) ? parsed : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);
  const code = currency.trim().toUpperCase() || "USD";
  return `${code} ${formatted}`;
}
