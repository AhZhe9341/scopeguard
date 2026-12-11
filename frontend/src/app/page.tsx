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
import {
  buildDocumentDraftPayload,
  canApproveQuote,
  filterCapabilitiesByCategory,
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

  const [opportunityCode, setOpportunityCode] = useState(INITIAL_OPPORTUNITY_CODE);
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
        setUser(profile);
        await refreshOpportunityContext(INITIAL_OPPORTUNITY_CODE);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setInitializingSession(false);
      });
    return () => {
      active = false;
    };
  }, [api, refreshOpportunityContext]);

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

  async function handleLoadContext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await refreshOpportunityContext(opportunityCode);
      setQuoteDraft(null);
      setStatusMessage(`Loaded context for ${opportunityCode}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to load opportunity context");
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
  const pendingApprovalCount = approvals.filter((item) => item.status === "PENDING").length;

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
            opportunityCode={opportunityCode}
            documentCount={documents.length}
            latestRiskLevel={latestAssessment?.risk_level ?? null}
            pendingApprovalCount={pendingApprovalCount}
            busy={busy}
            onOpportunityCodeChange={setOpportunityCode}
            onLoadContext={handleLoadContext}
          />

          <div className="sg-workspace">
            <div className="sg-col">
              <DocumentIngestionSection
                opportunityCode={opportunityCode}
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
                quoteDraft={quoteDraft}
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
