import { useId, type ReactNode } from 'react';
import { Icon } from './Identity';
import './choices.css';

type Option = { value: string; label: ReactNode };

export function Choices({
  label, options, value, onChange, disabled = false, hideLabel = false, layout = 'segments',
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  hideLabel?: boolean;
  layout?: 'segments' | 'frames' | 'rows';
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-labelledby={name} className="cs-choices" data-layout={layout}>
      <span className={hideLabel ? 'cs-sr-only' : 'cs-choice-title'} id={name}>{label}</span>
      <div className="cs-options">
        {options.map((option) => (
          <label key={option.value} className="cs-choice">
            <input type="radio" name={name} value={option.value} disabled={disabled}
              checked={option.value === value} onChange={() => onChange(option.value)} />
            <span className="cs-choice-face">
              {option.label}
              <span className="cs-choice-tick"><Icon name="check" /></span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
