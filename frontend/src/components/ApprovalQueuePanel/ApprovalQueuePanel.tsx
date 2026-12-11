import { ApprovalDecision, ApprovalItem } from "@/lib/governance-api";

interface ApprovalQueuePanelProps {
  approvals: ApprovalItem[];
  approverAllowed: boolean;
  busy: boolean;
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
  busy,
  onDecide,
}: ApprovalQueuePanelProps) {
  const pendingCount = approvals.filter((item) => item.status === "PENDING").length;

  return (
    <section aria-labelledby="approval-queue-heading" className="sg-card">
      <div className="sg-card-header">
        <h2 id="approval-queue-heading" className="sg-card-title">
          Approval Queue
        </h2>
        <span
          className={
            pendingCount > 0 ? "sg-badge sg-badge-warning sg-tabular" : "sg-badge sg-tabular"
          }
        >
          {pendingCount} pending
        </span>
      </div>

      {approvals.length === 0 ? (
        <p role="status" className="sg-empty">
          No approval requests for this opportunity.
        </p>
      ) : (
        <ul className="sg-list">
          {approvals.map((item) => (
            <li key={item.id} className="sg-list-item">
              <div className="sg-item-row">
                <span className={getApprovalBadgeClass(item.status)}>{item.status}</span>
              </div>
              <div className="sg-item-meta">{item.reason}</div>
              {item.status === "PENDING" &&
                (approverAllowed ? (
                  <div className="sg-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDecide(item.id, "APPROVED")}
                      className="sg-btn sg-btn-primary sg-btn-sm"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDecide(item.id, "REJECTED")}
                      className="sg-btn sg-btn-danger sg-btn-sm"
                    >
                      Reject
                    </button>
                  </div>
                ) : (
                  <p className="sg-hint">
                    View-only: requires an authorized approver role to decide.
                  </p>
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
