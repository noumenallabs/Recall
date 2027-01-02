'use client';

import {useId} from 'react';
import {Chip} from '../ui/Chip';
import {
  activeSubjectGroup,
  applySubjectGroupPreset,
  FOCUS_SUBJECTS,
  SUBJECT_GROUP_PRESETS,
  toggleFocusSubject,
  type FocusSubject,
  type SubjectGroupId,
} from '../../lib/focus-subjects';

export interface FocusSubjectsPickerProps {
  /** Currently selected focus subjects. Empty array means all 19 subjects. */
  value: readonly FocusSubject[];
  onChange: (next: FocusSubject[]) => void;
  /** Optional label above the picker. Pass `null` to omit (e.g. when a parent heading labels it). */
  label?: string | null;
  /** Optional id for an external aria-labelledby reference when label is omitted. */
  'aria-labelledby'?: string;
  /** Form field name for native HTML submission (e.g. "focusSubjects" on /onboarding). */
  inputName?: string;
  /** Set to false during SSR/no-JS on /onboarding so native checkboxes render without JS. */
  hydrated?: boolean;
  disabled?: boolean;
  className?: string;
  /** Helper note shown below the chips. */
  helperText?: string;
}

export function FocusSubjectsPicker({
  value,
  onChange,
  label = 'Focus subjects (optional)',
  'aria-labelledby': externalLabelId,
  inputName,
  hydrated = true,
  disabled = false,
  className,
  helperText = 'Due reviews from earlier subjects still appear on schedule.',
}: FocusSubjectsPickerProps) {
  const internalLabelId = useId();
  const labelId = label !== null ? internalLabelId : externalLabelId;
  const activeGroup = activeSubjectGroup(value);
  const selectedSet = new Set<FocusSubject>(value);

  function handlePreset(groupId: SubjectGroupId) {
    if (disabled) return;
    onChange(applySubjectGroupPreset(groupId));
  }

  function handleToggle(subject: FocusSubject) {
    if (disabled) return;
    onChange(toggleFocusSubject(value, subject));
  }

  return (
    <div
      className={className ? `focus-subjects ${className}` : 'focus-subjects'}
      role="group"
      aria-labelledby={labelId}
    >
      {label !== null ? (
        <span id={internalLabelId} className="ui-field__label">
          {label}
        </span>
      ) : null}

      {hydrated ? (
        <div className="focus-subjects__presets" role="group" aria-label="Subject group presets">
          {SUBJECT_GROUP_PRESETS.map((preset) => {
            const isActive = activeGroup === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className="focus-subjects__preset ui-tactile"
                aria-pressed={isActive}
                data-active={isActive ? 'true' : 'false'}
                disabled={disabled}
                onClick={() => handlePreset(preset.id)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {hydrated && inputName
        ? value.map((subject) => (
            <input key={subject} type="hidden" name={inputName} value={subject} />
          ))
        : null}

      <div className="focus-subjects__chips">
        {FOCUS_SUBJECTS.map((subject) => {
          const isSelected = selectedSet.has(subject);
          if (!hydrated && inputName) {
            return (
              <label key={subject} className="focus-subjects__nojs-chip ui-tactile">
                <input
                  type="checkbox"
                  name={inputName}
                  value={subject}
                  defaultChecked={isSelected}
                  disabled={disabled}
                  className="focus-subjects__nojs-input"
                />
                <span>{subject}</span>
              </label>
            );
          }
          return (
            <Chip
              key={subject}
              selected={isSelected}
              showCheck={false}
              disabled={disabled}
              onClick={() => handleToggle(subject)}
            >
              {subject}
            </Chip>
          );
        })}
      </div>

      {helperText ? <p className="h2-meta focus-subjects__note">{helperText}</p> : null}
    </div>
  );
}
