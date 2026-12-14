import {
  buildCsrfHeaders,
  extractApiErrorMessage,
  generateIdempotencyKey,
  normalizeOpportunityCode,
} from "./api-client";

export type FetchLike = typeof fetch;

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  roles: string[];
  preferred_locale: string;
  csrf_token?: string | null;
}

export interface LoginResponse {
  user: UserProfile;
  csrf_token: string;
}

export interface CreateCapabilityInput {
  code: string;
  name: string;
  category: string;
  description?: string;
  base_effort_days: string | number;
  unit_daily_rate: string | number;
  min_margin_pct?: string | number;
  required_roles?: string[];
  tags?: string[];
}

export interface CapabilityItem {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  base_effort_days: string;
  unit_daily_rate: string;
  min_margin_pct: string;
  required_roles: string[];
  tags: string[];
  version: number;
  is_active: boolean;
}

export interface CreateDocumentInput {
  opportunity_code: string;
  title: string;
  filename: string;
  mime_type: string;
  content_text: string;
}

export interface DocumentItem {
  id: string;
  opportunity_code: string;
  title: string;
  filename: string;
  mime_type: string;
  byte_size: number;
  sha256_hex: string;
  storage_key: string;
  status: string;
}

export interface EvaluateScopeInput {
  opportunity_code: string;
  document_id?: string | null;
  requirements: string[];
  notes?: string;
}

export interface ScopeAssessment {
  id: string;
  opportunity_code: string;
  document_id: string | null;
  risk_level: string;
  total_effort_days: string;
  estimated_base_cost: string;
  matched_capabilities: Array<Record<string, unknown>>;
  guardrail_flags: Array<Record<string, unknown>>;
  notes: string;
}

export interface CalculateQuoteInput {
  opportunity_code: string;
  assessment_id?: string | null;
  base_cost_total?: string | number | null;
  discount_pct?: string | number;
  target_margin_pct?: string | number;
  currency?: string;
}

export interface QuoteDraft {
  id: string;
  opportunity_code: string;
  assessment_id: string | null;
  currency: string;
  base_cost_total: string;
  discount_pct: string;
  quoted_total: string;
  margin_pct: string;
  requires_approval: boolean;
  approval_id: string | null;
  status: string;
}

export type ApprovalDecision = "APPROVED" | "REJECTED";

export interface DecideApprovalInput {
  decision: ApprovalDecision;
  comment?: string | null;
}

export interface ApprovalItem {
  id: string;
  opportunity_code: string;
  subject_type: string;
  subject_id: string;
  reason: string;
  status: string;
  decision_comment: string | null;
  decided_at: string | null;
}

export interface GovernanceApiClient {
  login(email: string, password: string): Promise<LoginResponse>;
  logout(csrfToken: string): Promise<{ status: string }>;
  getMe(): Promise<UserProfile>;
  listCapabilities(category?: string): Promise<CapabilityItem[]>;
  createCapability(input: CreateCapabilityInput, csrfToken: string, idempotencyKey?: string): Promise<CapabilityItem>;
  listDocuments(opportunityCode: string): Promise<DocumentItem[]>;
  createDocument(input: CreateDocumentInput, csrfToken: string, idempotencyKey?: string): Promise<DocumentItem>;
  getDocumentDownloadUrl(documentId: string): string;
  deleteDocument(documentId: string, csrfToken: string): Promise<void>;
  getLatestScopeAssessment(opportunityCode: string): Promise<ScopeAssessment>;
  evaluateScope(input: EvaluateScopeInput, csrfToken: string, idempotencyKey?: string): Promise<ScopeAssessment>;
  calculateQuote(input: CalculateQuoteInput, csrfToken: string, idempotencyKey?: string): Promise<QuoteDraft>;
  listApprovals(opportunityCode?: string, status?: string): Promise<ApprovalItem[]>;
  decideApproval(
    approvalId: string,
    input: DecideApprovalInput,
    csrfToken: string,
    idempotencyKey?: string,
  ): Promise<ApprovalItem>;
}

function joinUrl(baseUrl: string, path: string, params?: Record<string, string | undefined>): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const search = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v && v.trim().length > 0) {
        search.set(k, v.trim());
      }
    }
  }
  const qs = search.toString();
  return qs ? `${cleanBase}${cleanPath}?${qs}` : `${cleanBase}${cleanPath}`;
}

async function parseJsonOrThrow<T>(res: Response, fallbackError: string): Promise<T> {
  const text = await res.text();
  let parsed: unknown = null;
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(parsed, `${fallbackError} (HTTP ${res.status})`));
  }
  return parsed as T;
}

export function createGovernanceApiClient(
  baseUrl = "",
  fetchFn: FetchLike = fetch,
): GovernanceApiClient {
  async function postJson<T>(
    path: string,
    body: unknown,
    options: { csrfToken?: string; idempotencyKey?: string },
    fallbackError: string,
  ): Promise<T> {
    const res = await fetchFn(joinUrl(baseUrl, path), {
      method: "POST",
      credentials: "include",
      headers: buildCsrfHeaders({
        csrfToken: options.csrfToken,
        idempotencyKey: options.idempotencyKey,
      }),
      body: JSON.stringify(body),
    });
    return parseJsonOrThrow<T>(res, fallbackError);
  }

  async function getJson<T>(
    path: string,
    params: Record<string, string | undefined> | undefined,
    fallbackError: string,
  ): Promise<T> {
    const res = await fetchFn(joinUrl(baseUrl, path, params), {
      method: "GET",
      credentials: "include",
    });
    return parseJsonOrThrow<T>(res, fallbackError);
  }

  return {
    login(email, password) {
      return postJson<LoginResponse>("/api/auth/login", { email, password }, {}, "Login failed");
    },

    logout(csrfToken) {
      return postJson<{ status: string }>(
        "/api/auth/logout",
        {},
        { csrfToken },
        "Logout failed",
      );
    },

    getMe() {
      return getJson<UserProfile>("/api/auth/me", undefined, "Failed to load current user");
    },

    async listCapabilities(category) {
      const data = await getJson<{ items: CapabilityItem[] }>(
        "/api/capabilities",
        { category },
        "Failed to list capabilities",
      );
      return data.items;
    },

    createCapability(input, csrfToken, idempotencyKey = generateIdempotencyKey()) {
      return postJson<CapabilityItem>(
        "/api/capabilities",
        {
          ...input,
          code: input.code.trim().toUpperCase(),
          category: input.category.trim().toUpperCase(),
          base_effort_days: String(input.base_effort_days),
          unit_daily_rate: String(input.unit_daily_rate),
          min_margin_pct: String(input.min_margin_pct ?? "20.00"),
        },
        { csrfToken, idempotencyKey },
        "Failed to create capability",
      );
    },

    async listDocuments(opportunityCode) {
      const data = await getJson<{ items: DocumentItem[] }>(
        "/api/documents",
        { opportunity_code: normalizeOpportunityCode(opportunityCode) },
        "Failed to list documents",
      );
      return data.items;
    },

    createDocument(input, csrfToken, idempotencyKey = generateIdempotencyKey()) {
      return postJson<DocumentItem>(
        "/api/documents",
        {
          ...input,
          opportunity_code: normalizeOpportunityCode(input.opportunity_code),
        },
        { csrfToken, idempotencyKey },
        "Failed to upload document",
      );
    },

    async deleteDocument(documentId, csrfToken) {
      const url = joinUrl(baseUrl, `/api/documents/${encodeURIComponent(documentId)}`);
      const resp = await fetch(url, {
        method: "DELETE",
        credentials: "include",
        headers: buildCsrfHeaders({ csrfToken }),
      });
      if (!resp.ok) {
        let payload: unknown = null;
        try {
          payload = await resp.json();
        } catch {
          payload = null;
        }
        throw new Error(extractApiErrorMessage(payload, "Failed to remove document"));
      }
    },
    getDocumentDownloadUrl(documentId) {
      return joinUrl(baseUrl, `/api/documents/${encodeURIComponent(documentId)}/download`);
    },

    getLatestScopeAssessment(opportunityCode) {
      return getJson<ScopeAssessment>(
        "/api/scope-assessments/latest",
        { opportunity_code: normalizeOpportunityCode(opportunityCode) },
        "Failed to fetch latest scope assessment",
      );
    },

    evaluateScope(input, csrfToken, idempotencyKey = generateIdempotencyKey()) {
      return postJson<ScopeAssessment>(
        "/api/scope-assessments/evaluate",
        {
          ...input,
          opportunity_code: normalizeOpportunityCode(input.opportunity_code),
        },
        { csrfToken, idempotencyKey },
        "Failed to evaluate scope",
      );
    },

    calculateQuote(input, csrfToken, idempotencyKey = generateIdempotencyKey()) {
      return postJson<QuoteDraft>(
        "/api/quotes/calculate",
        {
          ...input,
          opportunity_code: normalizeOpportunityCode(input.opportunity_code),
          discount_pct: String(input.discount_pct ?? "0.00"),
          target_margin_pct: String(input.target_margin_pct ?? "20.00"),
          currency: (input.currency ?? "USD").trim().toUpperCase(),
        },
        { csrfToken, idempotencyKey },
        "Failed to calculate quote",
      );
    },

    async listApprovals(opportunityCode, status) {
      const data = await getJson<{ items: ApprovalItem[] }>(
        "/api/approvals",
        {
          opportunity_code: opportunityCode ? normalizeOpportunityCode(opportunityCode) : undefined,
          status,
        },
        "Failed to list approvals",
      );
      return data.items;
    },

    decideApproval(approvalId, input, csrfToken, idempotencyKey = generateIdempotencyKey()) {
      return postJson<ApprovalItem>(
        `/api/approvals/${encodeURIComponent(approvalId)}/decide`,
        input,
        { csrfToken, idempotencyKey },
        "Failed to decide approval",
      );
    },
  };
}
