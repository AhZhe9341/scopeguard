import { describe, expect, it } from "vitest";
import {
  canApproveQuote,
  formatCurrencyAmount,
  summarizeScopeRisk,
} from "../src/lib/governance-workflow";

describe("ScopeGuard governance workflow helpers", () => {
  it("evaluates approver permissions from user roles", () => {
    expect(canApproveQuote(["PRESALES"])).toBe(false);
    expect(canApproveQuote(["SALES_LEAD"])).toBe(true);
    expect(canApproveQuote(["DELIVERY_LEAD"])).toBe(true);
    expect(canApproveQuote(["ADMIN"])).toBe(true);
  });

  it("summarizes scope risk with effort days and guardrail flag count", () => {
    expect(
      summarizeScopeRisk({
        riskLevel: "MEDIUM",
        totalEffortDays: "8.00",
        guardrailFlagCount: 1,
      }),
    ).toBe("MEDIUM · 8.00d · 1 guardrail flag(s)");
  });

  it("formats decimal currency strings cleanly", () => {
    expect(formatCurrencyAmount("12500.5", "USD")).toBe("USD 12,500.50");
    expect(formatCurrencyAmount("not-a-number", "USD")).toBe("USD 0.00");
  });
});
