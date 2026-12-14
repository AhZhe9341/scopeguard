"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ApprovalQueuePanel } from "@/components/ApprovalQueuePanel/ApprovalQueuePanel";
import { CapabilityCatalogPanel } from "@/components/CapabilityCatalogPanel/CapabilityCatalogPanel";
import { DocumentIngestionSection } from "@/components/DocumentIngestionSection/DocumentIngestionSection";
import { QuoteGuardrailSection } from "@/components/QuoteGuardrailSection/QuoteGuardrailSection";
import { ScopeEvaluationSection } from "@/components/ScopeEvaluationSection/ScopeEvaluationSection";
import { SignInPanel } from "@/components/SignInPanel/SignInPanel";
import { WorkbenchHeader } from "@/components/WorkbenchHeader/WorkbenchHeader";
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
import { clearCsrfToken, loadCsrfToken, saveCsrfToken } from "@/lib/csrf-storage";
import {
  buildDocumentDraftPayload,
  canApproveQuote,
  filterCapabilitiesByCategory,
  normalizeOpportunityCode,
  resolveSessionCsrfToken,
  syncQuoteDraftWithApprovals,
} from "@/lib/governance-workflow";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const INITIAL_OPPORTUNITY_CODE = "OPP-2026-01";

export default function GovernanceWorkbenchPage() {
  const api = useMemo(() => createGovernanceApiClient(DEFAULT_API_BASE), []);

  const [email, setEmail] = useState("admin@scopeguard.local");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [initializingSession, setInitializingSession] = useState(true);

  const [activeOpportunityCode, setActiveOpportunityCode] = useState(INITIAL_OPPORTUNITY_CODE);
  const [opportunityCodeInput, setOpportunityCodeInput] = useState(INITIAL_OPPORTUNITY_CODE);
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
  const [latestAssessment, setLatestAssessment] = useState<ScopeAssessment | null>(null);
  const [quoteDraft, setQuoteDraft] = useState<QuoteDraft | null>(null);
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
        const recoveredCsrf = resolveSessionCsrfToken(profile.csrf_token, loadCsrfToken());
        if (!recoveredCsrf) {
          clearCsrfToken();
          setCsrfToken("");
          setUser(null);
          setErrorMessage("Session CSRF token unavailable. Please sign in again.");
          return;
        }
        setUser(profile);
        setCsrfToken(recoveredCsrf);
        saveCsrfToken(recoveredCsrf);
        await refreshOpportunityContext(INITIAL_OPPORTUNITY_CODE);
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setCsrfToken("");
          clearCsrfToken();
        }
      })
      .finally(() => {
        if (active) setInitializingSession(false);
      });
    return () => {
      active = false;
    };
  }, [api, refreshOpportunityContext]);

  async function runAction(fallbackError: string, action: () => Promise<void>) {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await action();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : fallbackError);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("Login failed", async () => {
      const res = await api.login(email, password);
      setUser(res.user);
      setCsrfToken(res.csrf_token);
      saveCsrfToken(res.csrf_token);
      setPassword("");
      await refreshOpportunityContext(activeOpportunityCode);
      setStatusMessage(`Signed in as ${res.user.email}`);
    });
  }

  async function handleLogout() {
    await runAction("Logout failed", async () => {
      await api.logout(csrfToken);
      clearCsrfToken();
      setCsrfToken("");
      setUser(null);
      setCapabilities([]);
      setDocuments([]);
      setLatestAssessment(null);
      setQuoteDraft(null);
      setApprovals([]);
      setStatusMessage("Signed out");
    });
  }

  async function handleLoadContext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetCode = normalizeOpportunityCode(opportunityCodeInput, activeOpportunityCode);
    setOpportunityCodeInput(targetCode);
    await runAction("Failed to load opportunity context", async () => {
      await refreshOpportunityContext(targetCode);
      setActiveOpportunityCode(targetCode);
      setQuoteDraft(null);
      setStatusMessage(`Loaded context for ${targetCode}`);
    });
  }

  async function handleUploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("Failed to upload document", async () => {
      const payload = buildDocumentDraftPayload({
        opportunityCode: activeOpportunityCode,
        title: docTitle,
        filename: docFilename,
        mimeType: docMimeType,
        contentText: docContentText,
      });
      await api.createDocument(payload, csrfToken);
      setDocuments(await api.listDocuments(activeOpportunityCode));
      setStatusMessage(`Uploaded document ${payload.filename}`);
    });
  }

  async function handleEvaluateScope() {
    await runAction("Failed to evaluate scope", async () => {
      const reqs = requirementsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const result = await api.evaluateScope(
        {
          opportunity_code: activeOpportunityCode,
          document_id: documents[0]?.id ?? latestAssessment?.document_id ?? null,
          requirements: reqs,
        },
        csrfToken,
      );
      setLatestAssessment(result);
      setStatusMessage(`Scope evaluated (${result.risk_level})`);
    });
  }

  async function handleCalculateQuote() {
    await runAction("Failed to calculate quote", async () => {
      const draft = await api.calculateQuote(
        {
          opportunity_code: activeOpportunityCode,
          assessment_id: latestAssessment?.id ?? null,
          base_cost_total: latestAssessment ? latestAssessment.estimated_base_cost : "5000.00",
          discount_pct: discountPct,
          target_margin_pct: targetMarginPct,
          currency: "USD",
        },
        csrfToken,
      );
      setQuoteDraft(draft);
      setApprovals(await api.listApprovals(activeOpportunityCode));
      setStatusMessage(
        draft.requires_approval
          ? "Quote created with approval required due to margin guardrail"
          : "Quote calculated within margin guardrail",
      );
    });
  }

  async function handleApprovalDecision(approvalId: string, decision: ApprovalDecision) {
    await runAction("Failed to decide approval", async () => {
      await api.decideApproval(approvalId, { decision }, csrfToken);
      setApprovals(await api.listApprovals(activeOpportunityCode));
      setStatusMessage(`Approval marked as ${decision}`);
    });
  }

  const approverAllowed = canApproveQuote(user?.roles);
  const visibleCapabilities = filterCapabilitiesByCategory(capabilities, categoryFilter);
  const pendingApprovalCount = approvals.filter((item) => item.status === "PENDING").length;
  const syncedQuoteDraft = syncQuoteDraftWithApprovals(quoteDraft, approvals);

  return (
    <main aria-busy={busy || initializingSession} className="sg-shell">
      <header className="sg-topbar">
        <h1 className="sg-title">ScopeGuard V1 {"\u2014"} Pre-Sales Governance Workbench</h1>
        <p className="sg-subtitle">
          Capability catalog, RFP document ingestion, scope risk evaluation, margin guardrails, and
          approval routing.
        </p>
      </header>

      {(statusMessage || errorMessage) && (
        <div className="sg-live-region">
          {statusMessage && (
            <p role="status" className="sg-alert sg-alert-success">
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p role="alert" className="sg-alert sg-alert-danger">
              {errorMessage}
            </p>
          )}
        </div>
      )}

      {initializingSession ? (
        <div
          role="status"
          aria-live="polite"
          aria-label="Checking active session"
          className="sg-skeleton-group"
        >
          <div className="sg-skeleton" style={{ width: "40%" }} />
          <div className="sg-skeleton sg-skeleton-tall" />
        </div>
      ) : !user ? (
        <SignInPanel
          email={email}
          password={password}
          busy={busy}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onSubmit={handleLogin}
        />
      ) : (
        <div className="sg-stack">
          <WorkbenchHeader
            user={user}
            activeOpportunityCode={activeOpportunityCode}
            opportunityCodeInput={opportunityCodeInput}
            documentCount={documents.length}
            latestRiskLevel={latestAssessment?.risk_level ?? null}
            pendingApprovalCount={pendingApprovalCount}
            busy={busy}
            onOpportunityCodeChange={setOpportunityCodeInput}
            onLoadContext={handleLoadContext}
            onLogout={handleLogout}
          />

          <div className="sg-workspace">
            <div className="sg-col">
              <DocumentIngestionSection
                opportunityCode={activeOpportunityCode}
                docTitle={docTitle}
                docFilename={docFilename}
                docMimeType={docMimeType}
                docContentText={docContentText}
                documents={documents}
                busy={busy}
                onDocTitleChange={setDocTitle}
                onDocFilenameChange={setDocFilename}
                onDocMimeTypeChange={setDocMimeType}
                onDocContentTextChange={setDocContentText}
                onSubmit={handleUploadDocument}
                getDownloadUrl={(docId) => api.getDocumentDownloadUrl(docId)}
              />

              <ScopeEvaluationSection
                requirementsText={requirementsText}
                latestAssessment={latestAssessment}
                busy={busy}
                onRequirementsChange={setRequirementsText}
                onEvaluate={handleEvaluateScope}
              />

              <QuoteGuardrailSection
                discountPct={discountPct}
                targetMarginPct={targetMarginPct}
                latestAssessment={latestAssessment}
                quoteDraft={syncedQuoteDraft}
                busy={busy}
                onDiscountChange={setDiscountPct}
                onTargetMarginChange={setTargetMarginPct}
                onCalculate={handleCalculateQuote}
              />
            </div>

            <div className="sg-col">
              <ApprovalQueuePanel
                approvals={approvals}
                approverAllowed={approverAllowed}
                busy={busy}
                onDecide={handleApprovalDecision}
              />

              <CapabilityCatalogPanel
                capabilities={visibleCapabilities}
                totalCount={capabilities.length}
                categoryFilter={categoryFilter}
                onCategoryFilterChange={setCategoryFilter}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
