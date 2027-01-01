import { usePeople } from './workspace';

export function PlanningConsent({
  compact,
  allowed,
  change,
  busy,
}: {
  compact?: boolean;
  allowed: boolean;
  change: (value: boolean) => void;
  busy: boolean;
}) {
  const { searches } = usePeople();
  if (searches === 0 && !busy)
    return (
      <p role="status" className="cs-hint">
        You’ve used this visit’s searches. You can still review clips and{' '}
        <a href="#wishes">open your wishes</a>.
      </p>
    );
  return (
    <>
      {searches !== undefined && searches > 0 && (
        <p className="cs-hint" role="status">
          {searches === 1 ? 'One search left' : 'Two searches left'} this visit.
        </p>
      )}
      <label className="cs-checkbox-row">
        <input
          type="checkbox"
          required
          disabled={busy}
          checked={allowed}
          onChange={(e) => change(e.target.checked)}
        />
        <span>
          {compact ? (
            <>Allow a third-party AI service to plan this search from timing and sound variation only. No words or video.</>
          ) : (
            <>Allow a third-party AI service to choose where to start. This step is required for a new search. We send only your timing preference and how much the sound varies.
            We never send it your words or recordings.</>
          )}
        </span>
      </label>
    </>
  );
}

export interface RecordedPlan {
  strategy: 'lead' | 'follow' | 'whole';
  expanded: boolean;
}

function describePlan({ strategy, expanded }: RecordedPlan) {
  const first =
    strategy === 'whole'
      ? 'The agent chose your full selection first.'
      : strategy === 'lead'
        ? 'The agent started with the sounds leading up to your mark.'
        : 'The agent started with the sounds just after your mark.';
  if (!expanded) return first;
  return (
    first +
    (strategy === 'whole' ? ' It also checked a shorter section.' : ' It then checked your full selection.')
  );
}

export function AgentPlan(plan: RecordedPlan & { inline?: boolean }) {
  return plan.inline ? <>{describePlan(plan)}</> : <p className="cs-hint">{describePlan(plan)}</p>;
}
