import { useEffect, useState, type KeyboardEvent } from 'react';
import { MAX_GOAL_LENGTH } from '../../core/goals';

interface Props {
  value: string;
  placeholder: string;
  label: string;
  className: string;
  onCommit: (v: string) => void;
}

/** A goal field that saves when it loses focus or on Enter (like the desktop goals card). */
export function GoalField({ value, placeholder, label, className, onCommit }: Props) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const enter = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
  return (
    <input
      className={className} aria-label={label} placeholder={placeholder} maxLength={MAX_GOAL_LENGTH} value={draft} enterKeyHint="done"
      onChange={(e) => setDraft(e.target.value)} onBlur={() => draft !== value && onCommit(draft)} onKeyDown={enter}
    />
  );
}
