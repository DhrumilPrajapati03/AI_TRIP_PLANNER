/**
 * Wayfold: the whole trip folded into one message. The mark is a folded map,
 * three panels, with the planned route running across the folds to its last stop.
 */
export function WayfoldMark({ className = "size-8" }: { className?: string }) {
  return <svg viewBox="0 0 32 32" className={className} aria-hidden>
    <rect width="32" height="32" rx="9" fill="#172a3a" />
    <path d="M6.5 10.5 12.5 8v15.5l-6 2.5z" fill="#b8c78a" />
    <path d="M12.5 8l7 2.5V26l-7-2.5z" fill="#8a9a5b" />
    <path d="M19.5 10.5 25.5 8v15.5l-6 2.5z" fill="#b8c78a" />
    <path d="M9.2 21.8c2.6-.6 3.6-4.6 6.6-5.2s4.4-3.4 6.8-4.6" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="9.2" cy="21.8" r="1.9" fill="#fff" />
    <circle cx="22.6" cy="12" r="2.3" fill="#f5b83d" stroke="#172a3a" strokeWidth="1" />
  </svg>;
}

export const BRAND = "Wayfold";

export function WayfoldLogo({ collapse = false, className = "" }: { collapse?: boolean; className?: string }) {
  return <span className={`flex items-center gap-2.5 text-lg font-semibold tracking-tight whitespace-nowrap ${className}`}>
    <WayfoldMark />
    <span className={collapse ? "hidden min-[440px]:inline" : ""}>{BRAND}</span>
  </span>;
}
