import React, { useState } from 'react';

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: number;
  onValueChange: (value: number) => void;
  /** Value restored on blur when the field is left empty or invalid (defaults to 0). */
  emptyValue?: number;
  /** Round parsed numbers to integers (truncated toward zero). */
  integer?: boolean;
  /** Only emit values > 0 while typing; restores emptyValue on blur if <= 0 or empty. */
  minPositive?: boolean;
}

/**
 * Controlled numeric input that lets the user clear the field completely while focused
 * and automatically restores `emptyValue` (default 0) when blurred while empty/invalid.
 */
export const NumberInput: React.FC<NumberInputProps> = ({
  value,
  onValueChange,
  emptyValue = 0,
  integer = false,
  minPositive = false,
  onFocus,
  onBlur,
  ...rest
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const safeExternal = Number.isFinite(value) ? String(value) : String(emptyValue);
  const [draft, setDraft] = useState(safeExternal);

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return null;
    }
    return integer ? Math.trunc(parsed) : parsed;
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    setDraft(Number.isFinite(value) ? String(value) : String(emptyValue));
    onFocus?.(e);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    if (raw.trim() === '') {
      if (!minPositive) {
        onValueChange(emptyValue);
      }
      return;
    }
    const parsed = parseDraft(raw);
    if (parsed !== null) {
      if (!minPositive || parsed > 0) {
        onValueChange(parsed);
      }
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    const parsed = parseDraft(draft);
    const finalValue =
      parsed === null || (minPositive && parsed <= 0) ? emptyValue : parsed;
    setDraft(String(finalValue));
    if (finalValue !== value) {
      onValueChange(finalValue);
    }
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="number"
      value={isFocused ? draft : safeExternal}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};
