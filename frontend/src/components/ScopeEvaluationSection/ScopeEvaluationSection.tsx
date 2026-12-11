import { ScopeAssessment } from "@/lib/governance-api";
import { formatCurrencyAmount, summarizeScopeRisk } from "@/lib/governance-workflow";

interface ScopeEvaluationSectionProps {
  requirementsText: string;
  latestAssessment: ScopeAssessment | null;
  busy: boolean;
  onRequirementsChange: (value: string) => void;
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
  busy,
  onRequirementsChange,
  onEvaluate,
}: ScopeEvaluationSectionProps) {
  return (
    <section aria-labelledby="scope-eval-heading" className="sg-card">
      <div className="sg-card-header">
        <h2 id="scope-eval-heading" className="sg-card-title">
          2. Scope Evaluation
        </h2>
        {latestAssessment && (
          <span className={getRiskBadgeClass(latestAssessment.risk_level)}>
            Risk: {latestAssessment.risk_level}
          </span>
        )}
      </div>

      <div className="sg-form">
        <div className="sg-field">
          <label htmlFor="scope-requirements" className="sg-label">
            Customer Requirements (one item per line)
          </label>
          <textarea
            id="scope-requirements"
            rows={4}
            className="sg-textarea"
            value={requirementsText}
            onChange={(e) => onRequirementsChange(e.target.value)}
          />
          <p className="sg-hint">
            Evaluates capability coverage, effort estimate, and guardrail flags for the active
            opportunity.
          </p>
        </div>

        <div className="sg-actions">
          <button
            type="button"
            disabled={busy}
            onClick={onEvaluate}
            className="sg-btn sg-btn-primary"
          >
            {busy ? "Evaluating..." : "Evaluate Scope"}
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
              <dt>Estimated Base Cost</dt>
              <dd>{formatCurrencyAmount(latestAssessment.estimated_base_cost, "USD")}</dd>
            </div>
            <div>
              <dt>Guardrail Flags</dt>
              <dd>{latestAssessment.guardrail_flags.length}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <p role="status" className="sg-empty" style={{ marginTop: "1rem" }}>
          No scope assessment recorded yet for this opportunity.
        </p>
      )}
    </section>
  );
}
