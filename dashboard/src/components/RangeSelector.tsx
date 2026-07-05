import { CHART_RANGE_OPTIONS } from '../config';

export function RangeSelector({
  minutes,
  onChange,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-white/10 bg-white/5 p-1">
      {CHART_RANGE_OPTIONS.map((option) => (
        <button
          key={option.minutes}
          type="button"
          onClick={() => onChange(option.minutes)}
          className={`px-3 py-1 text-sm rounded-md transition-colors ${
            option.minutes === minutes
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
