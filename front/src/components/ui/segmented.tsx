import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = readonly [value: T, label: string];

type SegmentedProps<T extends string> = {
  name: string;
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
};

/** One radio group styled as a pill segment (D427). */
export function Segmented<T extends string>({ name, label, options, value, onChange, className }: SegmentedProps<T>) {
  return (
    <div className={cn("seg", className)} role="radiogroup" aria-label={label}>
      {options.map(([option, text]) => (
        <label key={option}>
          <input
            type="radio"
            name={name}
            value={option}
            id={`${name}-${option}`}
            checked={value === option}
            onChange={() => onChange(option)}
          />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}
