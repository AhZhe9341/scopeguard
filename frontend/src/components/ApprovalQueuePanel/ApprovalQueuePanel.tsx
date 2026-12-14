import type { ApprovalDecision, ApprovalItem } from "@/lib/governance-api";
import type { WorkbenchMessages } from "@/lib/i18n";

interface ApprovalQueuePanelProps {
  approvals: ApprovalItem[];
  approverAllowed: boolean;
  decidingApprovalId: string | null;
  anyBusy: boolean;
  recommended: boolean;
  messages: WorkbenchMessages["approvals"];
  onDecide: (approvalId: string, decision: ApprovalDecision) => void;
}

function getApprovalBadgeClass(status: string): string {
  const normalized = status.toUpperCase();
  if (normalized === "APPROVED") return "sg-badge sg-badge-success";
  if (normalized === "REJECTED") return "sg-badge sg-badge-danger";
  if (normalized === "PENDING") return "sg-badge sg-badge-warning";
  return "sg-badge";
}

export function ApprovalQueuePanel({
  approvals,
  approverAllowed,
  decidingApprovalId,
  anyBusy,
  recommended,
  messages,
  onDecide,
}: ApprovalQueuePanelProps) {
  const pendingCount = approvals.filter((item) => item.status === "PENDING").length;

  return (
    <section
      id="step-approval"
      tabIndex={-1}
      aria-labelledby="approval-queue-heading"
      className={recommended ? "sg-card sg-card-recommended" : "sg-card"}
    >
      <div className="sg-card-header">
        <h2 id="approval-queue-heading" className="sg-card-title">
          {messages.heading}
        </h2>
        <span
          className={
            pendingCount > 0 ? "sg-badge sg-badge-warning sg-tabular" : "sg-badge sg-tabular"
          }
        >
          {messages.pendingBadge(pendingCount)}
        </span>
      </div>

      {approvals.length === 0 ? (
        <div role="status" className="sg-empty">
          <div className="sg-empty-title">{messages.emptyTitle}</div>
          <p className="sg-hint sg-mt-1">{messages.emptyBody}</p>
        </div>
      ) : (
        <ul className="sg-list">
          {approvals.map((item) => {
            const normalizedStatus = item.status.trim().toUpperCase();
            const isDecidingThis = decidingApprovalId === item.id;
            return (
              <li key={item.id} className="sg-list-item">
                <div className="sg-item-row">
                  <span className={getApprovalBadgeClass(item.status)}>
                    {messages.statusLabels[normalizedStatus] ?? item.status}
                  </span>
                </div>
                <div className="sg-item-meta">{item.reason}</div>
                {normalizedStatus === "PENDING" &&
                  (approverAllowed ? (
                    <div className="sg-actions">
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => onDecide(item.id, "APPROVED")}
                        className="sg-btn sg-btn-primary sg-btn-sm"
                      >
                        {isDecidingThis ? messages.submitting : messages.approve}
                      </button>
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => onDecide(item.id, "REJECTED")}
                        className="sg-btn sg-btn-danger sg-btn-sm"
                      >
                        {isDecidingThis ? messages.submitting : messages.reject}
                      </button>
                    </div>
                  ) : (
                    <p className="sg-hint">{messages.viewOnlyHint}</p>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
