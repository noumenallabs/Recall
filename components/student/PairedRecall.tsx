import type {DiagnosticComparison} from '../../lib/traps';
import {PairedComparisonBar} from '../svg/Charts';

export function PairedRecall({comparison}: {comparison: DiagnosticComparison | null}) {
  if (!comparison || comparison.matched === 0) {
    return <p className="home-muted">No exact question versions were answered in both checks, so there’s no like-for-like comparison.</p>;
  }
  const {matched, baselineCorrect, recheckCorrect, excluded} = comparison;
  const firstPct = Math.round((baselineCorrect / matched) * 100);
  const recheckPct = Math.round((recheckCorrect / matched) * 100);
  return (
    <div className="home-muted" style={{display: 'flex', flexDirection: 'column', gap: 6}}>
      <PairedComparisonBar firstPct={firstPct} recheckPct={recheckPct} width={160} height={24} />
      <p>On the same {matched} question {matched === 1 ? 'version' : 'versions'}: baseline {baselineCorrect}/{matched}, day 30 {recheckCorrect}/{matched}.</p>
      {excluded > 0 ? <p>{excluded} baseline {excluded === 1 ? 'question isn’t' : 'questions aren’t'} included because an answer or its exact version wasn’t available in both checks.</p> : null}
      <p>This is performance on repeat questions, not predicted exam readiness.</p>
    </div>
  );
}
