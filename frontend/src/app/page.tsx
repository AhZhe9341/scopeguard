"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ApprovalDecision,
  ApprovalItem,
  CapabilityItem,
  createGovernanceApiClient,
  DocumentItem,
  QuoteDraft,
  ScopeAssessment,
  UserProfile,
} from "@/lib/governance-api";
import {
  buildDocumentDraftPayload,
  canApproveQuote,
  filterCapabilitiesByCategory,
  formatCurrencyAmount,
  summarizeScopeRisk,
} from "@/lib/governance-workflow";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export default function GovernanceWorkbenchPage() {
  const api = useMemo(() => createGovernanceApiClient(DEFAULT_API_BASE), []);

  const [email, setEmail] = useState("admin@scopeguard.local");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<UserProfile null |>(null);
  const [csrfToken, setCsrfToken] = useState("");

  const [opportunityCode, setOpportunityCode] = useState("OPP-2026-01");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [docTitle, setDocTitle] = useState("Customer RFP Requirement Brief");
  const [docFilename, setDocFilename] = useState("rfp-brief.md");
  const [docMimeType, setDocMimeType] = useState("text/markdown");
  const [docContentText, setDocContentText] = useState(
    "Enterprise SSO with OIDC\nImmutable compliance audit trail",
  );

  const [requirementsText, setRequirementsText] = useState(
    "Enterprise SSO with OIDC\nImmutable compliance audit trail",
  );
  const [discountPct, setDiscountPct] = useState("10.00");
  const [targetMarginPct, setTargetMarginPct] = useState("20.00");

  const [capabilities, setCapabilities] = useState<CapabilityItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [latestAssessment, setLatestAssessment] = useState<ScopeAssessment null |>(null);
  const [quoteDraft, setQuoteDraft] = useState<QuoteDraft null |>(null);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshOpportunityContext = useCallback(
    async (oppCode: string) => {
      const [caps, docs, pendingApprovals] = await Promise.all([
        api.listCapabilities(),
        api.listDocuments(oppCode),
        api.listApprovals(oppCode),
      ]);
      setCapabilities(caps);
      setDocuments(docs);
      setApprovals(pendingApprovals);
      try {
        const latest = await api.getLatestScopeAssessment(oppCode);
        setLatestAssessment(latest);
      } catch {
        setLatestAssessment(null);
      }
    },
    [api],
  );

  useEffect(() => {
    let active = true;
    api
      .getMe()
      .then(async (profile) => {
        if (!active) return;
        setUser(profile);
        await refreshOpportunityContext(opportunityCode);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, [api, opportunityCode, refreshOpportunityContext]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await api.login(email, password);
      setUser(res.user);
      setCsrfToken(res.csrf_token);
      setPassword("");
      await refreshOpportunityContext(opportunityCode);
      setStatusMessage(`Signed in as ${res.user.email}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const payload = buildDocumentDraftPayload({
        opportunityCode,
        title: docTitle,
        filename: docFilename,
        mimeType: docMimeType,
        contentText: docContentText,
      });
      await api.createDocument(payload, csrfToken);
      setDocuments(await api.listDocuments(opportunityCode));
      setStatusMessage(`Uploaded document ${payload.filename}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to upload document");
    } finally {
      setBusy(false);
    }
  }

  async function handleEvaluateScope() {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const reqs = requirementsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const result = await api.evaluateScope(
        {
          opportunity_code: opportunityCode,
          document_id: documents[0]?.id ?? latestAssessment?.document_id ?? null,
          requirements: reqs,
        },
        csrfToken,
      );
      setLatestAssessment(result);
      setStatusMessage(`Scope evaluated (${result.risk_level})`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to evaluate scope");
    } finally {
      setBusy(false);
    }
  }

  async function handleCalculateQuote() {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const draft = await api.calculateQuote(
        {
          opportunity_code: opportunityCode,
          assessment_id: latestAssessment?.id ?? null,
          base_cost_total: latestAssessment ? latestAssessment.estimated_base_cost : "5000.00",
          discount_pct: discountPct,
          target_margin_pct: targetMarginPct,
          currency: "USD",
        },
        csrfToken,
      );
      setQuoteDraft(draft);
      setApprovals(await api.listApprovals(opportunityCode));
      setStatusMessage(
        draft.requires_approval
          ? "Quote created with approval required due to margin guardrail"
          : "Quote calculated within margin guardrail",
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to calculate quote");
    } finally {
      setBusy(false);
    }
  }

  async function handleApprovalDecision(approvalId: string, decision: ApprovalDecision) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await api.decideApproval(approvalId, { decision }, csrfToken);
      setApprovals(await api.listApprovals(opportunityCode));
      setStatusMessage(`Approval marked as ${decision}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to decide approval");
    } finally {
      setBusy(false);
    }
  }

  const approverAllowed = canApproveQuote(user?.roles);
  const visibleCapabilities = filterCapabilitiesByCategory(capabilities, categoryFilter);

  return (
    <main style={{ maxWidth: 960, margin: "2rem auto", padding: "0 1rem", fontFamily: "sans-serif" }}>
      <h1>ScopeGuard V1 — Pre-Sales Governance Workbench</h1>

      {statusMessage && <p role="status">{statusMessage}</p>}
      {errorMessage && <p role="alert">{errorMessage}</p>}

      {!user ? (
        <form onSubmit={handleLogin} style={{ display: "grid", gap: "0.75rem", maxWidth: 420 }}>
          <h2>Sign In</h2>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? "Signing in..." : "Sign In"}
          </button>
        </form>
      ) : (
        <section style={{ display: "grid", gap: "1.5rem" }}>
          <div>
            <strong>{user.full_name}</strong> ({user.email}) — Roles: {user.roles.join(", ")}
          </div>

          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
            <label>
              Opportunity Code
              <input
                type="text"
                value={opportunityCode}
                onChange={(e) => setOpportunityCode(e.target.value)}
              />
            </label>
            <button type="button" disabled={busy} onClick={() => refreshOpportunityContext(opportunityCode)}>
              Load Opportunity Context
            </button>
          </div>

          <div>
            <h2>0. Capability Catalog & RFP Documents</h2>
            <label>
              Category Filter
              <input
                type="text"
                placeholder="e.g. SECURITY"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              />
            </label>
            <ul>
              {visibleCapabilities.map((cap) => (
                <li key={cap.id}>
                  <strong>{cap.code}</strong> ({cap.category}) — {cap.name} · {cap.base_effort_days}d ·{" "}
                  {formatCurrencyAmount(cap.unit_daily_rate, "USD")}/d
                </li>
              ))}
            </ul>

            <form onSubmit={handleUploadDocument} style={{ display: "grid", gap: "0.5rem", maxWidth: 540 }}>
              <h3>Upload RFP / Scope Document</h3>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Document title"
                required
              />
              <input
                type="text"
                value={docFilename}
                onChange={(e) => setDocFilename(e.target.value)}
                placeholder="Filename"
                required
              />
              <input
                type="text"
                value={docMimeType}
                onChange={(e) => setDocMimeType(e.target.value)}
                placeholder="MIME type"
              />
              <textarea
                rows={3}
                value={docContentText}
                onChange={(e) => setDocContentText(e.target.value)}
                required
              />
              <button type="submit" disabled={busy}>
                Stage & Upload Document
              </button>
            </form>

            <ul>
              {documents.map((doc) => (
                <li key={doc.id}>
                  <strong>{doc.filename}</strong> ({doc.status}, {doc.byte_size} bytes) —{" "}
                  <a href={api.getDocumentDownloadUrl(doc.id)}>Download</a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2>1. Scope Evaluation</h2>
            <textarea
              rows={4}
              style={{ width: "100%" }}
              value={requirementsText}
              onChange={(e) => setRequirementsText(e.target.value)}
            />
            <button type="button" disabled={busy} onClick={handleEvaluateScope}>
              Evaluate Scope
            </button>
            {latestAssessment && (
              <p>
                {summarizeScopeRisk({
                  riskLevel: latestAssessment.risk_level,
                  totalEffortDays: latestAssessment.total_effort_days,
                  guardrailFlagCount: latestAssessment.guardrail_flags.length,
                })}{" "}
                · Base Cost: {formatCurrencyAmount(latestAssessment.estimated_base_cost, "USD")}
              </p>
            )}
          </div>

          <div>
            <h2>2. Quote & Margin Guardrail</h2>
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              <label>
                Discount %
                <input value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} />
              </label>
              <label>
                Target Margin %
                <input value={targetMarginPct} onChange={(e) => setTargetMarginPct(e.target.value)} />
              </label>
              <button type="button" disabled={busy} onClick={handleCalculateQuote}>
                Calculate Quote
              </button>
            </div>
            {quoteDraft && (
              <p>
                Status: {quoteDraft.status} · Quoted Total:{" "}
                {formatCurrencyAmount(quoteDraft.quoted_total, quoteDraft.currency)} · Margin:{" "}
                {quoteDraft.margin_pct}% · Approval Required:{" "}
                {quoteDraft.requires_approval ? "Yes" : "No"}
              </p>
            )}
          </div>

          <div>
            <h2>3. Approval Queue</h2>
            {approvals.length === 0 ? (
              <p>No approval requests for this opportunity.</p>
            ) : (
              <ul>
                {approvals.map((item) => (
                  <li key={item.id}>
                    <strong>{item.status}</strong> — {item.reason}
                    {item.status === "PENDING" && approverAllowed && (
                      <span style={{ marginLeft: "0.5rem" }}>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprovalDecision(item.id, "APPROVED")}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprovalDecision(item.id, "REJECTED")}
                        >
                          Reject
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
