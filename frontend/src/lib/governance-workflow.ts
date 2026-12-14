import type { ApprovalItem, CapabilityItem, CreateDocumentInput, QuoteDraft } from "./governance-api";

export interface ScopeRiskSummaryInput {
  riskLevel: string;
  totalEffortDays: string;
  guardrailFlagCount: number;
}

export interface DocumentDraftInput {
  opportunityCode: string;
  title: string;
  filename: string;
  mimeType: string;
  contentText: string;
}

const APPROVER_ROLES = new Set(["SALES_LEAD", "DELIVERY_LEAD", "ADMIN"]);

export function canApproveQuote(roles: ReadonlyArray<string> | null | undefined): boolean {
  if (!roles || roles.length === 0) {
    return false;
  }
  return roles.some((role) => APPROVER_ROLES.has(role.trim().toUpperCase()));
}

export function summarizeScopeRisk(input: ScopeRiskSummaryInput): string {
  const normalizedRisk = input.riskLevel.trim().toUpperCase() || "UNKNOWN";
  const effort = input.totalEffortDays.trim() || "0.00";
  const flagCount = Math.max(0, Math.trunc(input.guardrailFlagCount));
  return `${normalizedRisk} · ${effort}d · ${flagCount} guardrail flag(s)`;
}

export function formatCurrencyAmount(rawAmount: string | number, currency = "USD"): string {
  const parsed = typeof rawAmount === "number" ? rawAmount : Number(rawAmount);
  const safeValue = Number.isFinite(parsed) ? parsed : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);
  const code = currency.trim().toUpperCase() || "USD";
  return `${code} ${formatted}`;
}

export function filterCapabilitiesByCategory(
  items: ReadonlyArray<CapabilityItem>,
  categoryFilter: string,
): CapabilityItem[] {
  const normalized = categoryFilter.trim().toUpperCase();
  if (!normalized) {
    return [...items];
  }
  return items.filter((item) => item.category.trim().toUpperCase() === normalized);
}

export function buildDocumentDraftPayload(input: DocumentDraftInput): CreateDocumentInput {
  const mime = input.mimeType.trim().toLowerCase();
  return {
    opportunity_code: input.opportunityCode.trim().toUpperCase(),
    title: input.title.trim(),
    filename: input.filename.trim(),
    mime_type: mime.length > 0 ? mime : "text/markdown",
    content_text: input.contentText,
  };
}

export interface QuoteApprovalPresentation {
  badgeLabel: string;
  badgeTone: "success" | "warning" | "danger";
  gateLabel: string;
}

export function syncQuoteDraftWithApprovals(
  quoteDraft: QuoteDraft | null,
  approvals: ReadonlyArray<ApprovalItem>,
): QuoteDraft | null {
  if (!quoteDraft) {
    return null;
  }

  const matchesQuoteSubject = (item: ApprovalItem) =>
    item.subject_type.trim().toUpperCase() === "QUOTE" && item.subject_id === quoteDraft.id;
  const matchingApproval = quoteDraft.approval_id
    ? (approvals.find((item) => item.id === quoteDraft.approval_id) ??
      approvals.find(matchesQuoteSubject))
    : approvals.find(matchesQuoteSubject);

  if (!matchingApproval) {
    return quoteDraft;
  }

  const decisionStatus = matchingApproval.status.trim().toUpperCase();
  if (decisionStatus !== "APPROVED" && decisionStatus !== "REJECTED") {
    return quoteDraft;
  }

  if (quoteDraft.status.trim().toUpperCase() === decisionStatus) {
    return quoteDraft;
  }

  return {
    ...quoteDraft,
    status: decisionStatus,
  };
}

export function getQuoteApprovalPresentation(quoteDraft: QuoteDraft): QuoteApprovalPresentation {
  const normalizedStatus = quoteDraft.status.trim().toUpperCase();
  if (normalizedStatus === "APPROVED") {
    return { badgeLabel: "Approved", badgeTone: "success", gateLabel: "Approved" };
  }
  if (normalizedStatus === "REJECTED") {
    return { badgeLabel: "Rejected", badgeTone: "danger", gateLabel: "Rejected" };
  }
  if (quoteDraft.requires_approval) {
    return {
      badgeLabel: "Approval Required",
      badgeTone: "warning",
      gateLabel: "Escalation Required",
    };
  }
  return { badgeLabel: "Within Guardrail", badgeTone: "success", gateLabel: "Auto-Cleared" };
}

export function resolveSessionCsrfToken(
  serverToken: string | null | undefined,
  storedToken: string | null | undefined,
): string {
  const fromServer = serverToken?.trim() ?? "";
  if (fromServer) {
    return fromServer;
  }
  return storedToken?.trim() ?? "";
}

export function normalizeOpportunityCode(rawCode: string, fallback: string): string {
  const normalized = rawCode.trim().toUpperCase();
  return normalized || fallback.trim().toUpperCase();
}
