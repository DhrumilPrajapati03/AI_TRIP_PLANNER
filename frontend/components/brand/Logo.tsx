export const BRAND = "Rahvello";

/**
 * "Rah" is Hindi for road. The mark is an R whose leg is the road, ending at the destination.
 * Keep app/icon.svg in step with this drawing.
 */
export function BrandMark({ className = "size-8" }: { className?: string }) {
  return <svg viewBox="0 0 32 32" className={className} aria-hidden>
    <rect width="32" height="32" rx="9" fill="#172a3a" />
    <g fill="none" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 16.5c.5 4.2 6.5 2.6 7.8 6.5" stroke="#b8c78a" />
      <path d="M9.5 24V8h6.8a4.25 4.25 0 0 1 0 8.5H9.5" stroke="#fff" />
    </g>
    <circle cx="22.8" cy="23.7" r="2.9" fill="#f5b83d" />
  </svg>;
}

export function BrandLogo({ collapse = false, className = "" }: { collapse?: boolean; className?: string }) {
  return <span className={`flex items-center gap-2.5 text-lg font-semibold tracking-tight whitespace-nowrap ${className}`}>
    <BrandMark />
    <span className={collapse ? "hidden min-[440px]:inline" : ""}>{BRAND}</span>
  </span>;
}
