import { FormEvent } from "react";
import { UserProfile } from "@/lib/governance-api";

interface WorkbenchHeaderProps {
  user: UserProfile;
  activeOpportunityCode: string;
  opportunityCodeInput: string;
  documentCount: number;
  latestRiskLevel: string | null;
  pendingApprovalCount: number;
  busy: boolean;
  onOpportunityCodeChange: (value: string) => void;
  onLoadContext: (event: FormEvent<HTMLFormElement>) => void;
  onLogout: () => void;
}

export function WorkbenchHeader({
  user,
  activeOpportunityCode,
  opportunityCodeInput,
  documentCount,
  latestRiskLevel,
  pendingApprovalCount,
  busy,
  onOpportunityCodeChange,
  onLoadContext,
  onLogout,
}: WorkbenchHeaderProps) {
  return (
    <section aria-label="Opportunity context and session summary" className="sg-context-bar">
      <div className="sg-identity-row">
        <div className="sg-identity-meta">
          <div className="sg-user-line">
            <strong>{user.full_name}</strong> ({user.email})
          </div>
          <div className="sg-roles" aria-label="Assigned roles">
            {user.roles.map((role) => (
              <span key={role} className="sg-badge">
                {role}
              </span>
            ))}
          </div>
        </div>

        <form onSubmit={onLoadContext} className="sg-context-form">
          <div className="sg-field">
            <label htmlFor="opportunity-code" className="sg-label">
              Opportunity Code
            </label>
            <input
              id="opportunity-code"
              type="text"
              className="sg-input sg-mono"
              value={opportunityCodeInput}
              onChange={(e) => onOpportunityCodeChange(e.target.value)}
              required
            />
          </div>
          <button type="submit" disabled={busy} className="sg-btn sg-btn-secondary">
            {busy ? "Loading..." : "Load Opportunity Context"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onLogout}
            className="sg-btn sg-btn-secondary"
          >
            Sign Out
          </button>
        </form>
      </div>

      <dl className="sg-kpi-grid sg-tabular">
        <div className="sg-kpi-item">
          <dt>Opportunity</dt>
          <dd className="sg-mono">{activeOpportunityCode}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>Staged Documents</dt>
          <dd>{documentCount}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>Latest Scope Risk</dt>
          <dd>{latestRiskLevel ?? "Not evaluated"}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>Pending Approvals</dt>
          <dd>{pendingApprovalCount}</dd>
        </div>
      </dl>
    </section>
  );
}
