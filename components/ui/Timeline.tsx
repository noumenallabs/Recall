import {cx} from './cx';

export type TimelineStepState = 'done' | 'current' | 'pending';

export type TimelineStep = {
  id: string;
  label: string;
  detail?: string | null;
  timestamp?: string | null;
  state: TimelineStepState;
};

export type TimelineProps = {
  steps: ReadonlyArray<TimelineStep>;
  label?: string;
  className?: string;
};

export function Timeline({steps, label = 'Status timeline', className}: TimelineProps) {
  return (
    <ol className={cx('mp-timeline', className)} aria-label={label}>
      {steps.map((step) => (
        <li key={step.id} className="mp-timeline__step" data-state={step.state}>
          <span className="mp-timeline__marker" aria-hidden="true">
            {step.state === 'done' ? '✓' : step.state === 'current' ? '•' : ''}
          </span>
          <div className="mp-timeline__body">
            <div className="mp-timeline__head">
              <span className="mp-timeline__label">{step.label}</span>
              {step.timestamp ? (
                <span className="mp-timeline__time ui-num">{step.timestamp}</span>
              ) : null}
            </div>
            {step.detail ? <p className="mp-timeline__detail">{step.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
