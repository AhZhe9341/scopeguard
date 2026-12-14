import { FormEvent } from "react";
import type { UserProfile } from "@/lib/governance-api";
import type { WorkbenchMessages } from "@/lib/i18n";

interface WorkbenchHeaderProps {
  user: UserProfile;
  activeOpportunityCode: string;
  opportunityCodeInput: string;
  hasUnsavedOpportunityChange: boolean;
  documentCount: number;
  latestRiskLevel: string | null;
  pendingApprovalCount: number;
  loadingContext: boolean;
  signingOut: boolean;
  anyBusy: boolean;
  messages: WorkbenchMessages["header"];
  onOpportunityCodeChange: (value: string) => void;
  onLoadContext: (event: FormEvent<HTMLFormElement>) => void;
  onLogout: () => void;
}

export function WorkbenchHeader({
  user,
  activeOpportunityCode,
  opportunityCodeInput,
  hasUnsavedOpportunityChange,
  documentCount,
  latestRiskLevel,
  pendingApprovalCount,
  loadingContext,
  signingOut,
  anyBusy,
  messages,
  onOpportunityCodeChange,
  onLoadContext,
  onLogout,
}: WorkbenchHeaderProps) {
  return (
    <section aria-label={messages.regionLabel} className="sg-context-bar">
      <div className="sg-identity-row">
        <div className="sg-identity-meta">
          <div className="sg-user-line">
            <strong>{user.full_name}</strong> ({user.email})
          </div>
          <div className="sg-roles" aria-label={messages.rolesLabel}>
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
              {messages.opportunityLabel}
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
          <button
            type="submit"
            disabled={anyBusy}
            className={
              hasUnsavedOpportunityChange
                ? "sg-btn sg-btn-primary"
                : "sg-btn sg-btn-secondary"
            }
          >
            {loadingContext
              ? messages.loadBusy
              : hasUnsavedOpportunityChange
                ? messages.switchReady
                : messages.loadIdle}
          </button>
          <button
            type="button"
            disabled={anyBusy}
            onClick={onLogout}
            className="sg-btn sg-btn-secondary"
          >
            {signingOut ? messages.signOutBusy : messages.signOutIdle}
          </button>
        </form>
      </div>

      {hasUnsavedOpportunityChange && (
        <p role="status" className="sg-callout sg-callout-warning sg-mt-3">
          {messages.pendingSwitchHint(activeOpportunityCode)}
        </p>
      )}

      <dl className="sg-kpi-grid sg-tabular">
        <div className="sg-kpi-item">
          <dt>{messages.kpiOpportunity}</dt>
          <dd className="sg-mono">{activeOpportunityCode}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>{messages.kpiDocuments}</dt>
          <dd>{documentCount}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>{messages.kpiRisk}</dt>
          <dd>{latestRiskLevel ?? messages.notEvaluated}</dd>
        </div>
        <div className="sg-kpi-item">
          <dt>{messages.kpiPendingApprovals}</dt>
          <dd>{pendingApprovalCount}</dd>
        </div>
      </dl>
    </section>
  );
}
