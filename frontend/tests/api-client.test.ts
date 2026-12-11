import { describe, expect, it } from "vitest";
import {
  buildCsrfHeaders,
  extractApiErrorMessage,
  normalizeOpportunityCode,
} from "../src/lib/api-client";

describe("ScopeGuard frontend client helpers", () => {
  it("normalizes opportunity codes to uppercase trimmed form", () => {
    expect(normalizeOpportunityCode("  opp-2026-01  ")).toBe("OPP-2026-01");
  });

  it("attaches X-CSRF-Token and Idempotency-Key headers when provided", () => {
    const headers = buildCsrfHeaders({
      csrfToken: "csrf-token-123",
      idempotencyKey: "idem-key-001",
    });
    expect(headers["X-CSRF-Token"]).toBe("csrf-token-123");
    expect(headers["Idempotency-Key"]).toBe("idem-key-001");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("extracts backend standard error messages with safe fallback", () => {
    expect(
      extractApiErrorMessage({ error: { code: "QUOTE_INVALID_DISCOUNT", message: "Invalid discount." } })
    ).toBe("Invalid discount.");
    expect(extractApiErrorMessage({}, "Fallback error")).toBe("Fallback error");
  });
});
