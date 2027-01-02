export default function AccountLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your account">
      <div className="space-y-2 border-b border-frf-forest/10 pb-5">
        <div className="h-3 w-28 animate-pulse rounded bg-frf-cream-dark" />
        <div className="h-7 w-56 animate-pulse rounded bg-frf-cream-dark" />
        <div className="h-4 w-72 animate-pulse rounded bg-frf-cream" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="rounded-xl border border-frf-forest/10 bg-white p-5 shadow-2xs"
          >
            <div className="h-3 w-24 animate-pulse rounded bg-frf-cream" />
            <div className="mt-3 h-7 w-20 animate-pulse rounded bg-frf-cream-dark" />
            <div className="mt-2 h-3 w-36 animate-pulse rounded bg-frf-cream" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-frf-forest/10 bg-white p-5 shadow-2xs">
        <div className="h-5 w-32 animate-pulse rounded bg-frf-cream-dark" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-16 animate-pulse rounded-lg bg-frf-ivory" />
          ))}
        </div>
      </div>
    </div>
  );
}
