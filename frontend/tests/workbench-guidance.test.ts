import { describe, expect, it } from "vitest";
import {
  computeMarginComparison,
  deriveWorkflowProgress,
  formatGuardrailFlag,
  inferFilenameFromTitle,
  inferMimeTypeFromFilename,
} from "../src/lib/workbench-guidance";

const baseQuote = {
  id: "quote-1",
  opportunity_code: "OPP-2026-01",
  assessment_id: "assess-1",
  currency: "USD",
  base_cost_total: "10000.00",
  discount_pct: "10.00",
  quoted_total: "11250.00",
  margin_pct: "11.11",
  requires_approval: true,
  approval_id: "appr-1",
  status: "PENDING_APPROVAL",
};

describe("Workflow guidance state machine", () => {
  it("guides a fresh opportunity to step 1 (documents)", () => {
    const progress = deriveWorkflowProgress({
      documentCount: 0,
      hasAssessment: false,
      quoteDraft: null,
      approvals: [],
    });

    expect(progress.recommendedStep).toBe("documents");
    expect(progress.completedCount).toBe(0);
    expect(progress.isComplete).toBe(false);
    expect(progress.steps).toEqual([
      { id: "documents", state: "current" },
      { id: "scope", state: "upcoming" },
      { id: "quote", state: "upcoming" },
      { id: "approval", state: "upcoming" },
    ]);
  });

  it("advances cleanly through scope, quote, pending approval, and completion", () => {
    const afterDoc = deriveWorkflowProgress({
      documentCount: 1,
      hasAssessment: false,
      quoteDraft: null,
      approvals: [],
    });
    expect(afterDoc.recommendedStep).toBe("scope");

    const afterScope = deriveWorkflowProgress({
      documentCount: 1,
      hasAssessment: true,
      quoteDraft: null,
      approvals: [],
    });
    expect(afterScope.recommendedStep).toBe("quote");

    const pendingApproval = deriveWorkflowProgress({
      documentCount: 1,
      hasAssessment: true,
      quoteDraft: baseQuote,
      approvals: [
        {
          id: "appr-1",
          opportunity_code: "OPP-2026-01",
          subject_type: "QUOTE",
          subject_id: "quote-1",
          reason: "Margin below target",
          status: "PENDING",
          decision_comment: null,
          decided_at: null,
        },
      ],
    });
    expect(pendingApproval.recommendedStep).toBe("approval");
    expect(pendingApproval.isComplete).toBe(false);

    const autoCleared = deriveWorkflowProgress({
      documentCount: 1,
      hasAssessment: true,
      quoteDraft: { ...baseQuote, requires_approval: false, approval_id: null, status: "DRAFT" },
      approvals: [],
    });
    expect(autoCleared.recommendedStep).toBeNull();
    expect(autoCleared.isComplete).toBe(true);
    expect(autoCleared.completedCount).toBe(4);
  });
});

describe("Margin comparison bar calculation", () => {
  it("computes positive delta and positions when margin meets target", () => {
    const res = computeMarginComparison("28.50", "20.00");
    expect(res.meetsTarget).toBe(true);
    expect(res.deltaPct).toBeCloseTo(8.5, 2);
    expect(res.actualPositionPct).toBeGreaterThan(res.targetPositionPct);
  });

  it("handles negative margins cleanly inside clamped gauge bounds", () => {
    const res = computeMarginComparison("-33.33", "20.00");
    expect(res.meetsTarget).toBe(false);
    expect(res.deltaPct).toBeCloseTo(-53.33, 2);
    expect(res.actualPositionPct).toBeGreaterThanOrEqual(0);
    expect(res.actualPositionPct).toBeLessThan(res.targetPositionPct);
  });
});

describe("Document filename and MIME inference", () => {
  it("infers MIME types for common plain-text RFP formats", () => {
    expect(inferMimeTypeFromFilename("brief.md")).toBe("text/markdown");
    expect(inferMimeTypeFromFilename("notes.TXT")).toBe("text/plain");
    expect(inferMimeTypeFromFilename("matrix.csv")).toBe("text/csv");
    expect(inferMimeTypeFromFilename("spec.json")).toBe("application/json");
    expect(inferMimeTypeFromFilename("unknown.bin")).toBe("text/plain");
  });

  it("builds a clean markdown filename from title or preserves fallback", () => {
    expect(inferFilenameFromTitle("Enterprise SSO RFP 2026")).toBe("enterprise-sso-rfp-2026.md");
    expect(inferFilenameFromTitle("   ")).toBe("rfp-brief.md");
  });
});

describe("Guardrail flag formatting", () => {
  it("formats structured scope guardrail objects into readable strings", () => {
    expect(
      formatGuardrailFlag({
        code: "UNMAPPED_REQUIREMENT",
        severity: "MEDIUM",
        requirement: "Custom ERP Connector",
      }),
    ).toBe("[MEDIUM] UNMAPPED_REQUIREMENT — Custom ERP Connector");

    expect(formatGuardrailFlag({ message: "High effort threshold exceeded" })).toBe(
      "High effort threshold exceeded",
    );
  });
});
