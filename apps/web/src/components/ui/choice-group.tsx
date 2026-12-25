import { useId } from "react";
import { cn } from "../../lib/utils";

interface ChoiceGroupProps {
  legend: string;
  name: string;
  options: readonly { value: string; label: string }[];
  defaultValue?: string;
  /** Controlled use, outside forms. */
  value?: string;
  onValueChange?: (value: string) => void;
  required?: boolean;
  error?: string;
}

/** Radio buttons shown as pills: every option is visible, one tap away, and works with the keyboard natively. */
export function ChoiceGroup({ legend, name, options, defaultValue, value, onValueChange, required, error }: ChoiceGroupProps) {
  const id = useId();
  return (
    <fieldset aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-sm font-medium leading-none">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative cursor-pointer">
            <input type="radio" name={name} value={option.value} {...(onValueChange ? { checked: option.value === value, onChange: () => onValueChange(option.value) } : { defaultChecked: option.value === defaultValue })} required={required} className="peer sr-only" />
            <span
              className={cn(
                "flex h-11 items-center rounded-full border border-input bg-card px-4 text-sm transition-colors duration-200 sm:h-10",
                "hover:bg-accent peer-checked:border-primary peer-checked:bg-primary peer-checked:font-medium peer-checked:text-primary-foreground",
                "peer-focus-visible:ring-4 peer-focus-visible:ring-ring/40",
                error && "border-destructive",
              )}
            >
              {option.label}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
