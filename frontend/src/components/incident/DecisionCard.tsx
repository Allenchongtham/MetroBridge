import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { ReasonChip } from '@/components/common/ReasonChip';
import type { DeployDecision } from '@/types/contracts';

const DECISION_STYLE = {
  deploy: {
    badge: '● DEPLOY BUSES',
    badgeClass: 'border-red-500/40 bg-red-500/20 text-red-400',
    summary: 'Recommend shuttle buses now. A plan follows for your approval.',
  },
  standby: {
    badge: '◐ STANDBY',
    badgeClass: 'border-amber-500/40 bg-amber-500/[0.07] text-amber-400',
    summary: 'Buses held on standby while the situation is re-assessed.',
  },
  none: {
    badge: '✓ NO BUSES NEEDED',
    badgeClass: 'border-gray-500/40 bg-gray-500/20 text-gray-300',
    summary: 'No buses needed: the disruption is expected to clear on its own.',
  },
} as const;

interface DecisionCardProps {
  decision?: DeployDecision;
}

/** Condense's deploy / standby / none decision with its reasons (brief 7.2). */
export function DecisionCard({ decision }: DecisionCardProps) {
  if (!decision) {
    return (
      <div className="bg-elevated flex items-center gap-2.5 rounded-md border border-line p-3.5 text-xs text-sec">
        <LoaderCircle className="h-4 w-4 animate-spin text-blue-400" />
        Assessing impact: estimating stranded people and expected duration…
      </div>
    );
  }
  const style = DECISION_STYLE[decision.decision];
  return (
    <div
      className="bg-elevated space-y-3 rounded-md border border-line p-3.5"
      data-testid="decision-card"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="section-label">Condense decision</span>
        <span
          className={clsx(
            'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
            style.badgeClass,
          )}
        >
          {style.badge}
        </span>
      </div>
      <p className="text-xs text-pri">{style.summary}</p>
      <div className="flex flex-wrap gap-1.5">
        {decision.reasons.map((r) => (
          <ReasonChip key={r} reason={r} />
        ))}
      </div>
    </div>
  );
}
