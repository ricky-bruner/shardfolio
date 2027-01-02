/** The dark showcase band used at the top of the main pages. */
export function PageBand({
  children,
  className = "py-8 sm:py-12 md:py-16",
  background,
}: {
  children: React.ReactNode;
  className?: string;
  /** CSS background in place of the night band (a collector's chosen one). */
  background?: string | null;
}) {
  return (
    <section className="relative overflow-hidden bg-night text-white" style={background ? { background } : undefined}>
      {!background && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_80%_40%,rgb(91_60_245/0.35),transparent_70%),radial-gradient(40%_60%_at_10%_100%,rgb(47_143_216/0.18),transparent_70%)]"
        />
      )}
      <div className={`relative mx-auto max-w-7xl px-4 sm:px-6 ${className}`}>{children}</div>
    </section>
  );
}

/** Big number over a small caps label, for use on the dark band. */
export function BandStat({
  value,
  label,
  short,
  of,
  wide = false,
}: {
  value: number | string;
  label: string;
  /** A shorter label for phones, where stats sit four across. */
  short?: string;
  of?: number;
  /** Left out on phones, to keep the rest on one line. */
  wide?: boolean;
}) {
  return (
    <div className={`flex flex-col-reverse ${wide ? "max-sm:hidden" : ""}`}>
      <dt className="text-xs font-medium uppercase tracking-[0.14em] text-white/50">
        {short ? (
          <>
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </dt>
      <dd className="font-display text-3xl font-bold tabular-nums">
        {value}
        {of !== undefined && <span className="text-lg font-semibold text-white/40"> / {of}</span>}
      </dd>
    </div>
  );
}
