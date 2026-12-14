import type { ScopeAssessment } from "@/lib/governance-api";
import { formatCurrencyAmount, summarizeScopeRisk } from "@/lib/governance-workflow";
import type { WorkbenchMessages } from "@/lib/i18n";
import { formatGuardrailFlag } from "@/lib/workbench-guidance";

interface ScopeEvaluationSectionProps {
  requirementsText: string;
  latestAssessment: ScopeAssessment | null;
  evaluating: boolean;
  anyBusy: boolean;
  recommended: boolean;
  messages: WorkbenchMessages["scope"];
  onRequirementsChange: (value: string) => void;
  onFillSample: () => void;
  onEvaluate: () => void;
}

function getRiskBadgeClass(riskLevel: string): string {
  const normalized = riskLevel.toUpperCase();
  if (normalized === "HIGH" || normalized === "CRITICAL") return "sg-badge sg-badge-danger";
  if (normalized === "MEDIUM") return "sg-badge sg-badge-warning";
  if (normalized === "LOW") return "sg-badge sg-badge-success";
  return "sg-badge";
}

export function ScopeEvaluationSection({
  requirementsText,
  latestAssessment,
  evaluating,
  anyBusy,
  recommended,
  messages,
  onRequirementsChange,
  onFillSample,
  onEvaluate,
}: ScopeEvaluationSectionProps) {
  return (
    <section
      id="step-scope"
      tabIndex={-1}
      aria-labelledby="scope-eval-heading"
      className={recommended ? "sg-card sg-card-recommended" : "sg-card"}
    >
      <div className="sg-card-header">
        <h2 id="scope-eval-heading" className="sg-card-title">
          {messages.heading}
        </h2>
        {latestAssessment && (
          <span className={getRiskBadgeClass(latestAssessment.risk_level)}>
            {messages.riskBadge(latestAssessment.risk_level)}
          </span>
        )}
      </div>

      <div className="sg-form">
        <div className="sg-field">
          <div className="sg-field-head">
            <label htmlFor="scope-requirements" className="sg-label">
              {messages.requirementsLabel}
            </label>
            <button
              type="button"
              disabled={anyBusy}
              onClick={onFillSample}
              className="sg-btn sg-btn-secondary sg-btn-sm"
            >
              {messages.fillSample}
            </button>
          </div>
          <textarea
            id="scope-requirements"
            rows={4}
            className="sg-textarea"
            value={requirementsText}
            onChange={(e) => onRequirementsChange(e.target.value)}
          />
          <p className="sg-hint">{messages.requirementsHint}</p>
        </div>

        <div className="sg-actions">
          <button
            type="button"
            disabled={anyBusy}
            onClick={onEvaluate}
            className={recommended ? "sg-btn sg-btn-primary" : "sg-btn sg-btn-secondary"}
          >
            {evaluating ? messages.evaluateBusy : messages.evaluateIdle}
          </button>
        </div>
      </div>

      {latestAssessment ? (
        <div className="sg-result-panel sg-tabular" aria-live="polite">
          <div className="sg-item-title">
            {summarizeScopeRisk({
              riskLevel: latestAssessment.risk_level,
              totalEffortDays: latestAssessment.total_effort_days,
              guardrailFlagCount: latestAssessment.guardrail_flags.length,
            })}
          </div>
          <dl className="sg-metric-grid">
            <div>
              <dt>{messages.baseCostLabel}</dt>
              <dd>{formatCurrencyAmount(latestAssessment.estimated_base_cost, "USD")}</dd>
            </div>
            <div>
              <dt>{messages.effortDaysLabel}</dt>
              <dd>{latestAssessment.total_effort_days}d</dd>
            </div>
            <div>
              <dt>{messages.flagsLabel}</dt>
              <dd>{latestAssessment.guardrail_flags.length}</dd>
            </div>
          </dl>
          {latestAssessment.guardrail_flags.length > 0 ? (
            <ul className="sg-flag-list">
              {latestAssessment.guardrail_flags.map((flag, index) => {
                const label = formatGuardrailFlag(flag);
                return (
                  <li key={`${index}-${label}`} className="sg-flag-item">
                    {label}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="sg-hint sg-mt-2">{messages.noFlagsText}</p>
          )}
        </div>
      ) : (
        <p role="status" className="sg-empty sg-mt-4">
          {messages.emptyState}
        </p>
      )}
    </section>
  );
}
