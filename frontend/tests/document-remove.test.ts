import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createGovernanceApiClient } from "../src/lib/governance-api";

describe("document removal support", () => {
  it("sends DELETE /api/documents/:id with CSRF header", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => null,
    });
    vi.stubGlobal("fetch", fetchMock);

    const api = createGovernanceApiClient("http://127.0.0.1:8000");
    await api.deleteDocument("doc-123", "csrf-xyz");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8000/api/documents/doc-123");
    expect(init.method).toBe("DELETE");
    expect(init.headers["X-CSRF-Token"]).toBe("csrf-xyz");
    vi.unstubAllGlobals();
  });

  it("wires onRemoveDocument and removingDocId into DocumentIngestionSection", () => {
    const page = readFileSync(resolve(__dirname, "../src/app/page.tsx"), "utf8");
    expect(page).toContain("removingDocId={removingDocId}");
    expect(page).toContain("onRemoveDocument={handleRemoveDocument}");
  });
it("uses subtle destructive Apple styling for the Remove button", () => {
    const docSection = readFileSync(
      resolve(__dirname, "../src/components/DocumentIngestionSection/DocumentIngestionSection.tsx"),
      "utf8",
    );
    expect(docSection).toContain("sg-btn-danger-subtle");
  });
});
