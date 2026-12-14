"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ApprovalQueuePanel } from "@/components/ApprovalQueuePanel/ApprovalQueuePanel";
import { CapabilityCatalogPanel } from "@/components/CapabilityCatalogPanel/CapabilityCatalogPanel";
import { DocumentIngestionSection } from "@/components/DocumentIngestionSection/DocumentIngestionSection";
import { QuoteGuardrailSection } from "@/components/QuoteGuardrailSection/QuoteGuardrailSection";
import { ScopeEvaluationSection } from "@/components/ScopeEvaluationSection/ScopeEvaluationSection";
import { SignInPanel } from "@/components/SignInPanel/SignInPanel";
import { ToastBanner } from "@/components/ToastBanner/ToastBanner";
import { WorkbenchHeader } from "@/components/WorkbenchHeader/WorkbenchHeader";
import { WorkflowStepper } from "@/components/WorkflowStepper/WorkflowStepper";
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
import {
  getMessages,
  Locale,
  loadLocalePreference,
  resolveInitialLocale,
  saveLocalePreference,
} from "@/lib/i18n";
import {
  deriveWorkflowProgress,
  inferFilenameFromTitle,
  WorkflowStepId,
} from "@/lib/workbench-guidance";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const INITIAL_OPPORTUNITY_CODE = "OPP-2026-01";

export default function GovernanceWorkbenchPage() {
  const api = useMemo(() => createGovernanceApiClient(DEFAULT_API_BASE), []);

  const [locale, setLocale] = useState<Locale>("zh-CN");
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
    "Customer requests SSO integration, audit logging, and bespoke legacy ERP migration.",
  );
  const [requirementsText, setRequirementsText] = useState(
    "SSO Authentication\nAudit Logging & Compliance Export\nCustom ERP Connector",
  );
  const [discountPct, setDiscountPct] = useState("10");
  const [targetMarginPct, setTargetMarginPct] = useState("20");

  const [capabilities, setCapabilities] = useState<CapabilityItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [latestAssessment, setLatestAssessment] = useState<ScopeAssessment | null>(null);
  const [quoteDraft, setQuoteDraft] = useState<QuoteDraft | null>(null);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);

  const messages = useMemo(() => getMessages(locale), [locale]);
  const anyBusy = activeAction !== null;

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const refreshOpportunityContext = useCallback(
    async (oppCode: string) => {
      const [caps, docs, approvalList] = await Promise.all([
        api.listCapabilities(),
        api.listDocuments(oppCode),
        api.listApprovals(oppCode),
      ]);
      setCapabilities(caps);
      setDocuments(docs);
      setApprovals(approvalList);

      try {
        const assessment = await api.getLatestScopeAssessment(oppCode);
        setLatestAssessment(assessment);
      } catch {
        setLatestAssessment(null);
      }
    },
    [api],
  );

  useEffect(() => {
    let active = true;
    const storedLocale = loadLocalePreference();
    if (storedLocale) {
      setLocale(storedLocale);
    }

    api
      .getMe()
      .then(async (profile) => {
        if (!active) return;
        const resolvedLocale = resolveInitialLocale(profile.preferred_locale, storedLocale);
        setLocale(resolvedLocale);

        const recoveredCsrf = resolveSessionCsrfToken(profile.csrf_token, loadCsrfToken());
        if (!recoveredCsrf) {
          clearCsrfToken();
          setCsrfToken("");
          setUser(null);
          setErrorMessage(getMessages(resolvedLocale).auth.sessionCsrfMissing);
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

  function handleLocaleChange(nextLocale: Locale) {
    setLocale(nextLocale);
    saveLocalePreference(nextLocale);
  }

  async function runAction(
    actionKey: string,
    fallbackError: string,
    action: () => Promise<void>,
  ) {
    setActiveAction(actionKey);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await action();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : fallbackError);
    } finally {
      setActiveAction(null);
    }
  }

  function handleJumpToStep(stepId: WorkflowStepId) {
    const target = document.getElementById(`step-${stepId}`);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    target.focus({ preventScroll: true });
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("login", messages.auth.loginFailed, async () => {
      const res = await api.login(email, password);
      setUser(res.user);
      setCsrfToken(res.csrf_token);
      saveCsrfToken(res.csrf_token);
      setPassword("");

      const storedLocale = loadLocalePreference();
      const nextLocale = resolveInitialLocale(res.user.preferred_locale, storedLocale);
      setLocale(nextLocale);

      await refreshOpportunityContext(activeOpportunityCode);
      setStatusMessage(getMessages(nextLocale).auth.signedInAs(res.user.email));
    });
  }

  async function handleLogout() {
    await runAction("logout", messages.auth.logoutFailed, async () => {
      await api.logout(csrfToken);
      clearCsrfToken();
      setCsrfToken("");
      setUser(null);
      setCapabilities([]);
      setDocuments([]);
      setLatestAssessment(null);
      setQuoteDraft(null);
      setApprovals([]);
      setStatusMessage(messages.auth.signedOut);
    });
  }

  async function handleLoadContext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetCode = normalizeOpportunityCode(opportunityCodeInput, activeOpportunityCode);
    setOpportunityCodeInput(targetCode);
    await runAction("context", messages.context.loadFailed, async () => {
      await refreshOpportunityContext(targetCode);
      setActiveOpportunityCode(targetCode);
      setQuoteDraft(null);
      setStatusMessage(messages.context.loadedStatus(targetCode));
    });
  }

  function handleLoadLocalFile(payload: {
    title: string;
    filename: string;
    mimeType: string;
    contentText: string;
  }) {
    setDocTitle(payload.title);
    setDocFilename(payload.filename);
    setDocMimeType(payload.mimeType);
    setDocContentText(payload.contentText);
    setErrorMessage(null);
    setStatusMessage(messages.documents.fileLoadedStatus(payload.filename));
  }

  function handleFillSampleDocument() {
    setDocTitle(messages.documents.sampleTitle);
    setDocFilename(messages.documents.sampleFilename);
    setDocMimeType("text/markdown");
    setDocContentText(messages.documents.sampleContent);
    setErrorMessage(null);
    setStatusMessage(messages.documents.sampleLoadedStatus);
  }

  async function handleUploadDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction("upload", messages.documents.uploadFailed, async () => {
      const resolvedFilename = docFilename.trim() || inferFilenameFromTitle(docTitle);
      const payload = buildDocumentDraftPayload({
        opportunityCode: activeOpportunityCode,
        title: docTitle,
        filename: resolvedFilename,
        mimeType: docMimeType,
        contentText: docContentText,
      });
      await api.createDocument(payload, csrfToken);
      setDocuments(await api.listDocuments(activeOpportunityCode));
      setStatusMessage(messages.documents.uploadedStatus(payload.filename));
    });
  }

  async function handleRemoveDocument(doc: DocumentItem) {
    await runAction(`remove-doc:${doc.id}`, messages.documents.removeFailed, async () => {
      await api.deleteDocument(doc.id, csrfToken);
      setDocuments(await api.listDocuments(activeOpportunityCode));
      setStatusMessage(messages.documents.removedStatus(doc.filename));
    });
  }

  function handleFillSampleRequirements() {
    setRequirementsText(messages.scope.sampleRequirements);
  }

  async function handleEvaluateScope() {
    await runAction("scope", messages.scope.evaluateFailed, async () => {
      const reqs = requirementsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const result = await api.evaluateScope(
        {
          opportunity_code: activeOpportunityCode,
          document_id: documents[0]?.id ?? latestAssessment?.document_id ?? null,
          requirements: reqs,
        },
        csrfToken,
      );
      setLatestAssessment(result);
      setStatusMessage(messages.scope.evaluatedStatus(result.risk_level));
    });
  }

  async function handleCalculateQuote() {
    await runAction("quote", messages.quote.calculateFailed, async () => {
      const draft = await api.calculateQuote(
        {
          opportunity_code: activeOpportunityCode,
          assessment_id: latestAssessment?.id ?? null,
          base_cost_total: latestAssessment ? latestAssessment.estimated_base_cost : "5000.00",
          discount_pct: discountPct,
          target_margin_pct: targetMarginPct,
        },
        csrfToken,
      );
      setQuoteDraft(draft);
      setApprovals(await api.listApprovals(activeOpportunityCode));
      setStatusMessage(
        draft.requires_approval
          ? messages.quote.createdApprovalRequired
          : messages.quote.createdAutoCleared,
      );
    });
  }

  async function handleApprovalDecision(approvalId: string, decision: ApprovalDecision) {
    await runAction(`approval:${approvalId}`, messages.approvals.decideFailed, async () => {
      await api.decideApproval(approvalId, { decision }, csrfToken);
      setApprovals(await api.listApprovals(activeOpportunityCode));
      setStatusMessage(messages.approvals.decidedStatus(decision));
    });
  }

  const approverAllowed = canApproveQuote(user?.roles);
  const visibleCapabilities = filterCapabilitiesByCategory(capabilities, categoryFilter);
  const capabilityCategories = useMemo(
    () => Array.from(new Set(capabilities.map((cap) => cap.category))).sort(),
    [capabilities],
  );
  const pendingApprovalCount = approvals.filter((item) => item.status === "PENDING").length;
  const syncedQuoteDraft = syncQuoteDraftWithApprovals(quoteDraft, approvals);
  const hasUnsavedOpportunityChange =
    opportunityCodeInput.trim().toUpperCase() !== activeOpportunityCode;
  const workflowProgress = deriveWorkflowProgress({
    documentCount: documents.length,
    hasAssessment: latestAssessment !== null,
    quoteDraft: syncedQuoteDraft,
    approvals,
  });
  const decidingApprovalId =
    activeAction && activeAction.startsWith("approval:")
      ? activeAction.slice("approval:".length)
      : null;
  const removingDocId =
    activeAction && activeAction.startsWith("remove-doc:")
      ? activeAction.slice("remove-doc:".length)
      : null;

  const isAuthView = !initializingSession && !user;

  return (
    <main
      aria-busy={anyBusy || initializingSession}
      className={isAuthView ? "sg-shell sg-shell-auth" : "sg-shell"}
    >
      {isAuthView ? (
        <div className="sg-auth-topbar">
          <div className="sg-lang-switch" role="group" aria-label={messages.topbar.languageLabel}>
            <button
              type="button"
              aria-pressed={locale === "zh-CN"}
              onClick={() => handleLocaleChange("zh-CN")}
              className={locale === "zh-CN" ? "sg-lang-btn sg-lang-btn-active" : "sg-lang-btn"}
            >
              中文
            </button>
            <button
              type="button"
              aria-pressed={locale === "en-US"}
              onClick={() => handleLocaleChange("en-US")}
              className={locale === "en-US" ? "sg-lang-btn sg-lang-btn-active" : "sg-lang-btn"}
            >
              EN
            </button>
          </div>
        </div>
      ) : (
        <header className="sg-topbar">
          <div className="sg-topbar-row">
            <div className="sg-topbar-brand">
              <span className="sg-topbar-mark" aria-hidden="true">SG</span>
              <div className="sg-topbar-copy">
                <h1 className="sg-title">{messages.topbar.title}</h1>
                <p className="sg-subtitle">{messages.topbar.subtitle}</p>
              </div>
            </div>
            <div className="sg-lang-switch" role="group" aria-label={messages.topbar.languageLabel}>
              <button
                type="button"
                aria-pressed={locale === "zh-CN"}
                onClick={() => handleLocaleChange("zh-CN")}
                className={locale === "zh-CN" ? "sg-lang-btn sg-lang-btn-active" : "sg-lang-btn"}
              >
                中文
              </button>
              <button
                type="button"
                aria-pressed={locale === "en-US"}
                onClick={() => handleLocaleChange("en-US")}
                className={locale === "en-US" ? "sg-lang-btn sg-lang-btn-active" : "sg-lang-btn"}
              >
                EN
              </button>
            </div>
          </div>
        </header>
      )}

      <ToastBanner
        statusMessage={statusMessage}
        errorMessage={errorMessage}
        dismissLabel={messages.toast.dismiss}
        onDismissStatus={() => setStatusMessage(null)}
        onDismissError={() => setErrorMessage(null)}
      />

      {initializingSession ? (
        <div
          role="status"
          aria-live="polite"
          aria-label={messages.topbar.checkingSession}
          className="sg-skeleton-group"
        >
          <div className="sg-skeleton sg-skeleton-short" />
          <div className="sg-skeleton sg-skeleton-tall" />
        </div>
      ) : !user ? (
        <div className="sg-auth-stage">
          <div className="sg-auth-brand">
            <span className="sg-auth-mark" aria-hidden="true">SG</span>
            <h1 className="sg-auth-title">{messages.topbar.title}</h1>
            <p className="sg-auth-subtitle">{messages.topbar.subtitle}</p>
          </div>
          <SignInPanel
            email={email}
            password={password}
            submitting={activeAction === "login"}
            messages={messages.auth}
            onEmailChange={setEmail}
            onPasswordChange={setPassword}
            onSubmit={handleLogin}
          />
        </div>
      ) : (
        <div className="sg-stack">
          <WorkbenchHeader
            user={user}
            activeOpportunityCode={activeOpportunityCode}
            opportunityCodeInput={opportunityCodeInput}
            hasUnsavedOpportunityChange={hasUnsavedOpportunityChange}
            documentCount={documents.length}
            latestRiskLevel={latestAssessment?.risk_level ?? null}
            pendingApprovalCount={pendingApprovalCount}
            loadingContext={activeAction === "context"}
            signingOut={activeAction === "logout"}
            anyBusy={anyBusy}
            messages={messages.header}
            onOpportunityCodeChange={setOpportunityCodeInput}
            onLoadContext={handleLoadContext}
            onLogout={handleLogout}
          />

          <WorkflowStepper
            progress={workflowProgress}
            messages={messages.stepper}
            onSelectStep={handleJumpToStep}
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
                uploading={activeAction === "upload"}
                removingDocId={removingDocId}
                anyBusy={anyBusy}
                recommended={workflowProgress.recommendedStep === "documents"}
                messages={messages.documents}
                onDocTitleChange={setDocTitle}
                onDocFilenameChange={setDocFilename}
                onDocMimeTypeChange={setDocMimeType}
                onDocContentTextChange={setDocContentText}
                onLoadLocalFile={handleLoadLocalFile}
                onLocalFileError={(msg) => setErrorMessage(msg)}
                onFillSample={handleFillSampleDocument}
                onSubmit={handleUploadDocument}
                onRemoveDocument={handleRemoveDocument}
                getDownloadUrl={(docId) => api.getDocumentDownloadUrl(docId)}
              />

              <ScopeEvaluationSection
                requirementsText={requirementsText}
                latestAssessment={latestAssessment}
                evaluating={activeAction === "scope"}
                anyBusy={anyBusy}
                recommended={workflowProgress.recommendedStep === "scope"}
                messages={messages.scope}
                onRequirementsChange={setRequirementsText}
                onFillSample={handleFillSampleRequirements}
                onEvaluate={handleEvaluateScope}
              />

              <QuoteGuardrailSection
                discountPct={discountPct}
                targetMarginPct={targetMarginPct}
                latestAssessment={latestAssessment}
                quoteDraft={syncedQuoteDraft}
                calculating={activeAction === "quote"}
                anyBusy={anyBusy}
                recommended={workflowProgress.recommendedStep === "quote"}
                messages={messages.quote}
                onDiscountChange={setDiscountPct}
                onTargetMarginChange={setTargetMarginPct}
                onJumpToScope={() => handleJumpToStep("scope")}
                onCalculate={handleCalculateQuote}
              />
            </div>

            <div className="sg-col">
              <ApprovalQueuePanel
                approvals={approvals}
                approverAllowed={approverAllowed}
                decidingApprovalId={decidingApprovalId}
                anyBusy={anyBusy}
                recommended={workflowProgress.recommendedStep === "approval"}
                messages={messages.approvals}
                onDecide={handleApprovalDecision}
              />

              <CapabilityCatalogPanel
                capabilities={visibleCapabilities}
                categories={capabilityCategories}
                totalCount={capabilities.length}
                categoryFilter={categoryFilter}
                messages={messages.catalog}
                onCategoryFilterChange={setCategoryFilter}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
