import { describe, expect, it } from "vitest";
import {
  canApproveQuote,
  formatCurrencyAmount,
  getQuoteApprovalPresentation,
  summarizeScopeRisk,
  normalizeOpportunityCode,
  resolveSessionCsrfToken,
  syncQuoteDraftWithApprovals,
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

describe("Quote guardrail approval synchronization", () => {
  const baseQuote = {
    id: "quote-2",
    opportunity_code: "OPP-2026-01",
    assessment_id: "assess-1",
    currency: "USD",
    base_cost_total: "10400.00",
    discount_pct: "40.00",
    quoted_total: "7800.00",
    margin_pct: "-33.33",
    requires_approval: true,
    approval_id: "appr-2",
    status: "PENDING_APPROVAL",
  };

  it("updates quote status when its matching approval is decided", () => {
    const approvals = [
      {
        id: "appr-1",
        opportunity_code: "OPP-2026-01",
        subject_type: "QUOTE",
        subject_id: "quote-1",
        reason: "Margin 11.11% is below target 20.00%.",
        status: "REJECTED",
        decision_comment: null,
        decided_at: "2026-12-14T02:00:00Z",
      },
      {
        id: "appr-2",
        opportunity_code: "OPP-2026-01",
        subject_type: "QUOTE",
        subject_id: "quote-2",
        reason: "Margin -33.33% is below target 20.00%.",
        status: "APPROVED",
        decision_comment: null,
        decided_at: "2026-12-14T02:01:00Z",
      },
    ];

    const synced = syncQuoteDraftWithApprovals(baseQuote, approvals);
    expect(synced?.status).toBe("APPROVED");
  });

  it("falls back to subject_id when approval_id is missing and ignores pending approvals", () => {
    const quoteWithoutApprovalId = { ...baseQuote, approval_id: null };
    const rejected = syncQuoteDraftWithApprovals(quoteWithoutApprovalId, [
      {
        id: "appr-2",
        opportunity_code: "OPP-2026-01",
        subject_type: "QUOTE",
        subject_id: "quote-2",
        reason: "Margin below target.",
        status: "REJECTED",
        decision_comment: null,
        decided_at: "2026-12-14T02:02:00Z",
      },
    ]);
    expect(rejected?.status).toBe("REJECTED");

    const stillPending = syncQuoteDraftWithApprovals(baseQuote, [
      {
        id: "appr-2",
        opportunity_code: "OPP-2026-01",
        subject_type: "QUOTE",
        subject_id: "quote-2",
        reason: "Margin below target.",
        status: "PENDING",
        decision_comment: null,
        decided_at: null,
      },
    ]);
    expect(stillPending?.status).toBe("PENDING_APPROVAL");
  });

  it("maps decided and auto-cleared quotes to accurate badge and gate labels", () => {
    expect(getQuoteApprovalPresentation({ ...baseQuote, status: "APPROVED" })).toEqual({
      badgeLabel: "Approved",
      badgeTone: "success",
      gateLabel: "Approved",
    });
    expect(getQuoteApprovalPresentation({ ...baseQuote, status: "REJECTED" })).toEqual({
      badgeLabel: "Rejected",
      badgeTone: "danger",
      gateLabel: "Rejected",
    });
    expect(
      getQuoteApprovalPresentation({ ...baseQuote, requires_approval: false, status: "DRAFT" }),
    ).toEqual({
      badgeLabel: "Within Guardrail",
      badgeTone: "success",
      gateLabel: "Auto-Cleared",
    });
  });
});

describe("Session recovery and opportunity context guards", () => {
  it("prefers server-issued CSRF token over sessionStorage and trims whitespace", () => {
    expect(resolveSessionCsrfToken("  server-csrf  ", "stored-csrf")).toBe("server-csrf");
    expect(resolveSessionCsrfToken(null, "  stored-csrf  ")).toBe("stored-csrf");
    expect(resolveSessionCsrfToken("   ", "")).toBe("");
  });

  it("normalizes opportunity codes and preserves fallback when input is blank", () => {
    expect(normalizeOpportunityCode("  opp-2026-02  ", "OPP-2026-01")).toBe("OPP-2026-02");
    expect(normalizeOpportunityCode("   ", "OPP-2026-01")).toBe("OPP-2026-01");
  });

  it("handles null quote drafts and ignores non-quote approvals on subject_id fallback", () => {
    expect(syncQuoteDraftWithApprovals(null, [])).toBeNull();
    const quote = {
      id: "shared-id",
      opportunity_code: "OPP-2026-01",
      assessment_id: null,
      currency: "USD",
      base_cost_total: "5000.00",
      discount_pct: "10.00",
      quoted_total: "5625.00",
      margin_pct: "11.11",
      requires_approval: true,
      approval_id: null,
      status: "PENDING_APPROVAL",
    };
    const synced = syncQuoteDraftWithApprovals(quote, [
      {
        id: "appr-other",
        opportunity_code: "OPP-2026-01",
        subject_type: "SCOPE",
        subject_id: "shared-id",
        reason: "Scope escalation",
        status: "APPROVED",
        decision_comment: null,
        decided_at: "2026-12-14T03:00:00Z",
      },
    ]);
    expect(synced?.status).toBe("PENDING_APPROVAL");
  });
});
