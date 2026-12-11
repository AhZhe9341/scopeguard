import { describe, expect, it, vi } from "vitest";
import { createGovernanceApiClient } from "../src/lib/governance-api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createGovernanceApiClient", () => {
  it("normalizes opportunity codes and sends CSRF + Idempotency-Key on mutations", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(
        {
          id: "doc-1",
          opportunity_code: "OPP-2026-09",
          title: "RFP Spec",
          filename: "rfp.md",
          mime_type: "text/markdown",
          byte_size: 12,
          sha256_hex: "abc",
          storage_key: "docs/rfp.md",
          status: "READY",
        },
        201,
      ),
    );

    const client = createGovernanceApiClient("http://localhost:8000", fetchMock);
    const created = await client.createDocument(
      {
        opportunity_code: "  opp-2026-09 ",
        title: "RFP Spec",
        filename: "rfp.md",
        mime_type: "text/markdown",
        content_text: "# Requirements",
      },
      "csrf-abc",
      "idem-doc-1",
    );

    expect(created.opportunity_code).toBe("OPP-2026-09");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/documents");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("csrf-abc");
    expect(headers["Idempotency-Key"]).toBe("idem-doc-1");
    expect(JSON.parse(String(init.body)).opportunity_code).toBe("OPP-2026-09");
  });

  it("queries scope, quotes, and approvals endpoints with normalized parameters", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          id: "quote-1",
          opportunity_code: "OPP-100",
          assessment_id: null,
          currency: "USD",
          base_cost_total: "5000.00",
          discount_pct: "15.00",
          quoted_total: "5312.50",
          margin_pct: "5.88",
          requires_approval: true,
          approval_id: "appr-1",
          status: "PENDING_APPROVAL",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [
            {
              id: "appr-1",
              opportunity_code: "OPP-100",
              subject_type: "QUOTE_DRAFT",
              subject_id: "quote-1",
              reason: "Low margin",
              status: "PENDING",
              decision_comment: null,
              decided_at: null,
            },
          ],
        }),
      );

    const client = createGovernanceApiClient("http://localhost:8000/", fetchMock);
    const quote = await client.calculateQuote(
      { opportunity_code: " opp-100 ", base_cost_total: 5000, discount_pct: 15 },
      "csrf-q",
      "idem-q",
    );
    expect(quote.requires_approval).toBe(true);

    const approvals = await client.listApprovals(" opp-100 ", "PENDING");
    expect(approvals).toHaveLength(1);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "http://localhost:8000/api/approvals?opportunity_code=OPP-100&status=PENDING",
    );
    expect(client.getDocumentDownloadUrl("doc-42")).toBe(
      "http://localhost:8000/api/documents/doc-42/download",
    );
  });

  it("surfaces backend error messages on non-2xx responses", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({ error: { code: "AUTH_CSRF_INVALID", message: "Invalid CSRF token." } }, 403),
    );

    const client = createGovernanceApiClient("http://localhost:8000", fetchMock);
    await expect(client.getMe()).rejects.toThrow("Invalid CSRF token.");
  });
});
