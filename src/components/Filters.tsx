/** Phones get filters as dropdowns, two to a row under a full-width search;
 *  desktop keeps its rows of chips. These are the shared pieces. */

/** Sizing for a filter control that sits two to a row on phones and at its
 *  natural width from `sm` up. Put it on the control's wrapper. */
export const HALF_ON_PHONE = "min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:flex-none sm:basis-auto";

/** A row of chips: hidden on phones, where a PhoneSelect stands in. */
export const CHIPS_FROM_SM = "hidden sm:flex";

/** The select style used across the filter bars. */
export const SELECT =
  "select-pill h-10 w-full rounded-full border border-line bg-surface pl-3.5 text-sm outline-none focus:border-accent sm:w-auto";

/** A dropdown standing in for a row of chips on phones only. */
export function PhoneSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  className = "min-w-0 flex-1 basis-[calc(50%-0.25rem)]",
}: {
  /** Sizing on phones; two to a row unless given. */
  className?: string;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string; hidden?: boolean }[];
}) {
  return (
    <label className={`${className} sm:hidden`}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={SELECT}>
        {options.map((o) => (
          <option key={o.value} value={o.value} hidden={o.hidden}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
