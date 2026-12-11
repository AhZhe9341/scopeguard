import { describe, expect, it } from "vitest";
import {
  buildDocumentDraftPayload,
  filterCapabilitiesByCategory,
} from "../src/lib/governance-workflow";
import type { CapabilityItem } from "../src/lib/governance-api";

const sampleCapabilities: CapabilityItem[] = [
  {
    id: "cap-1",
    code: "SSO-OIDC",
    name: "Enterprise SSO",
    category: "SECURITY",
    description: "OIDC / SAML federation",
    base_effort_days: "4.00",
    unit_daily_rate: "900.00",
    min_margin_pct: "20.00",
    required_roles: ["PRESALES"],
    tags: ["sso", "oidc"],
    version: 1,
    is_active: true,
  },
  {
    id: "cap-2",
    code: "AUDIT-LOG",
    name: "Immutable Audit Trail",
    category: "COMPLIANCE",
    description: "Append-only governance logs",
    base_effort_days: "3.00",
    unit_daily_rate: "850.00",
    min_margin_pct: "25.00",
    required_roles: ["DELIVERY_LEAD"],
    tags: ["audit"],
    version: 1,
    is_active: true,
  },
];

describe("ScopeGuard catalog and document helpers", () => {
  it("filters capabilities case-insensitively by category or returns all when blank", () => {
    expect(filterCapabilitiesByCategory(sampleCapabilities, "")).toHaveLength(2);
    expect(filterCapabilitiesByCategory(sampleCapabilities, "security")).toHaveLength(1);
    expect(filterCapabilitiesByCategory(sampleCapabilities, "COMPLIANCE")[0]?.code).toBe("AUDIT-LOG");
  });

  it("normalizes document upload payload with default markdown mime type", () => {
    const payload = buildDocumentDraftPayload({
      opportunityCode: "  opp-2026-88 ",
      title: "  Security Addendum ",
      filename: "  sec-addendum.md ",
      mimeType: "  ",
      contentText: "OIDC required",
    });
    expect(payload).toEqual({
      opportunity_code: "OPP-2026-88",
      title: "Security Addendum",
      filename: "sec-addendum.md",
      mime_type: "text/markdown",
      content_text: "OIDC required",
    });
  });
});
