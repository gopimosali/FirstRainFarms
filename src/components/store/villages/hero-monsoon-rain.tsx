/**
 * Subtle, atmospheric falling monsoon rain overlay for the Our Villages hero.
 * Pure CSS-animated SVG layers (zero JS runtime cost), hidden/static under prefers-reduced-motion.
 */
export function HeroMonsoonRain() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden"
    >
      {/* Distant gentle rain curtain */}
      <div className="frf-rain-layer frf-rain-slow absolute -inset-x-24 -top-full bottom-0 opacity-45" />
      {/* Closer sunlit silver rain shower */}
      <div className="frf-rain-layer frf-rain-fast absolute -inset-x-24 -top-full bottom-0 opacity-60" />
    </div>
  );
}
