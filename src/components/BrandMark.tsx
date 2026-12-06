/**
 * Sorek brand mark — a grape cluster with a sun-coloured leaf.
 * SVG geometry ported from BrandMark.kt / ic_launcher_foreground.xml.
 *
 * Viewport 80 units; coordinates mapped from the 108-unit launcher grid.
 */

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 36, className }: BrandMarkProps) {
  const r = 8.25;   // grape radius in viewBox units
  const sr = 3.5;   // stem width

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="לוגו קהילת שורק"
      role="img"
    >
      {/* Background rounded square */}
      <rect width="100" height="100" rx="30" fill="var(--color-primary)" />

      {/* Leaf (sun-coloured) */}
      <path
        d="M50.6 31.9 C55.6 16.9 70.6 14.4 78.1 19.4 C73.1 31.9 60.6 36.9 50.6 31.9 Z"
        fill="var(--color-sun)"
      />

      {/* Stem */}
      <line
        x1="48.1" y1="36.9"
        x2="51.9" y2="24.4"
        stroke="white"
        strokeWidth={sr}
        strokeLinecap="round"
      />

      {/* Grape cluster — 3 on top, 2 in middle, 1 at bottom */}
      <circle cx="30.6" cy="44.4" r={r} fill="white" />
      <circle cx="48.1" cy="44.4" r={r} fill="white" />
      <circle cx="65.6" cy="44.4" r={r} fill="white" />
      <circle cx="39.4" cy="60.6" r={r} fill="white" />
      <circle cx="56.9" cy="60.6" r={r} fill="white" />
      <circle cx="48.1" cy="76.9" r={r} fill="white" />
    </svg>
  );
}

export default BrandMark;
