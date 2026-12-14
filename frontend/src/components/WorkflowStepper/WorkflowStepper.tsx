import type { WorkbenchMessages } from "@/lib/i18n";
import type { WorkflowProgress, WorkflowStepId } from "@/lib/workbench-guidance";

interface WorkflowStepperProps {
  progress: WorkflowProgress;
  messages: WorkbenchMessages["stepper"];
  onSelectStep: (stepId: WorkflowStepId) => void;
}

export function WorkflowStepper({ progress, messages, onSelectStep }: WorkflowStepperProps) {
  const nextHint = progress.recommendedStep
    ? messages.stepHints[progress.recommendedStep]
    : messages.allDoneText;

  return (
    <nav aria-label={messages.regionLabel} className="sg-stepper">
      <div className="sg-stepper-top">
        <p className="sg-stepper-guide">
          {progress.recommendedStep && <strong>{messages.nextPrefix}</strong>}
          <span>{nextHint}</span>
        </p>
        <span className="sg-badge sg-tabular">
          {messages.progressLabel(progress.completedCount, progress.steps.length)}
        </span>
      </div>

      <ol className="sg-step-list">
        {progress.steps.map((step) => {
          const stateLabel =
            step.state === "completed"
              ? messages.statusCompleted
              : step.state === "current"
                ? messages.statusCurrent
                : messages.statusUpcoming;
          return (
            <li key={step.id} className="sg-step-item">
              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                aria-current={step.state === "current" ? "step" : undefined}
                className={`sg-step-btn sg-step-${step.state}`}
              >
                <span className="sg-step-name">{messages.stepLabels[step.id]}</span>
                <span className="sg-step-state">
                  {step.state === "completed" ? "✓ " : ""}
                  {stateLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
