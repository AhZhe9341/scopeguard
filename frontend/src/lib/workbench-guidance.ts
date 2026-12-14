import type { ApprovalItem, QuoteDraft } from "./governance-api";

export type WorkflowStepId = "documents" | "scope" | "quote" | "approval";
export type WorkflowStepState = "completed" | "current" | "upcoming";

export interface WorkflowStepStatus {
  id: WorkflowStepId;
  state: WorkflowStepState;
}

export interface WorkflowProgress {
  steps: WorkflowStepStatus[];
  recommendedStep: WorkflowStepId | null;
  completedCount: number;
  isComplete: boolean;
}

export interface WorkflowProgressInput {
  documentCount: number;
  hasAssessment: boolean;
  quoteDraft: QuoteDraft | null;
  approvals: ReadonlyArray<ApprovalItem>;
}

export interface MarginComparison {
  actualPct: number;
  targetPct: number;
  deltaPct: number;
  meetsTarget: boolean;
  actualPositionPct: number;
  targetPositionPct: number;
}

const STEP_ORDER: ReadonlyArray<WorkflowStepId> = ["documents", "scope", "quote", "approval"];

export function deriveWorkflowProgress(input: WorkflowProgressInput): WorkflowProgress {
  const hasPendingApproval = input.approvals.some(
    (item) => item.status.trim().toUpperCase() === "PENDING",
  );
  const quoteStatus = input.quoteDraft ? input.quoteDraft.status.trim().toUpperCase() : "";
  const approvalDone =
    !hasPendingApproval &&
    input.quoteDraft !== null &&
    (!input.quoteDraft.requires_approval ||
      quoteStatus === "APPROVED" ||
      quoteStatus === "REJECTED");

  const doneByStep: Record<WorkflowStepId, boolean> = {
    documents: input.documentCount > 0,
    scope: input.hasAssessment,
    quote: input.quoteDraft !== null,
    approval: approvalDone,
  };

  const recommendedStep = STEP_ORDER.find((stepId) => !doneByStep[stepId]) ?? null;
  const steps: WorkflowStepStatus[] = STEP_ORDER.map((id) => {
    if (doneByStep[id]) {
      return { id, state: "completed" };
    }
    if (id === recommendedStep) {
      return { id, state: "current" };
    }
    return { id, state: "upcoming" };
  });

  const completedCount = steps.filter((step) => step.state === "completed").length;

  return {
    steps,
    recommendedStep,
    completedCount,
    isComplete: completedCount === STEP_ORDER.length,
  };
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, Number(value.toFixed(1))));
}

export function computeMarginComparison(
  marginPctRaw: string | number,
  targetMarginPctRaw: string | number,
): MarginComparison {
  const actualParsed = Number(marginPctRaw);
  const targetParsed = Number(targetMarginPctRaw);
  const actualPct = Number.isFinite(actualParsed) ? actualParsed : 0;
  const targetPct = Number.isFinite(targetParsed) ? targetParsed : 0;
  const deltaPct = Number((actualPct - targetPct).toFixed(2));
  const meetsTarget = actualPct >= targetPct;

  const minScale = Math.min(-40, actualPct - 10, targetPct - 10);
  const maxScale = Math.max(60, actualPct + 10, targetPct + 10);
  const span = Math.max(1, maxScale - minScale);

  const actualPositionPct = clampPct(((actualPct - minScale) / span) * 100);
  const targetPositionPct = clampPct(((targetPct - minScale) / span) * 100);

  return {
    actualPct,
    targetPct,
    deltaPct,
    meetsTarget,
    actualPositionPct,
    targetPositionPct,
  };
}

export function inferMimeTypeFromFilename(filename: string): string {
  const normalized = filename.trim().toLowerCase();
  if (normalized.endsWith(".md") || normalized.endsWith(".markdown")) {
    return "text/markdown";
  }
  if (normalized.endsWith(".csv")) {
    return "text/csv";
  }
  if (normalized.endsWith(".json")) {
    return "application/json";
  }
  if (normalized.endsWith(".xml")) {
    return "application/xml";
  }
  if (normalized.endsWith(".html") || normalized.endsWith(".htm")) {
    return "text/html";
  }
  return "text/plain";
}

export function inferFilenameFromTitle(title: string, fallback = "rfp-brief.md"): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) {
    return fallback;
  }
  return `${slug}.md`;
}

export function formatGuardrailFlag(flag: Record<string, unknown>): string {
  const severity = typeof flag.severity === "string" ? flag.severity.trim() : "";
  const code = typeof flag.code === "string" ? flag.code.trim() : "";
  const detail =
    typeof flag.requirement === "string"
      ? flag.requirement.trim()
      : typeof flag.message === "string"
        ? flag.message.trim()
        : "";

  const prefix = [severity ? `[${severity}]` : "", code].filter(Boolean).join(" ");
  if (prefix && detail) {
    return `${prefix} — ${detail}`;
  }
  if (prefix) return prefix;
  if (detail) return detail;
  return JSON.stringify(flag);
}
