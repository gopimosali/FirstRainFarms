/**
 * IST (Asia/Kolkata, UTC+05:30) date utilities.
 * Prevents 00:00–05:30 IST off-by-one bugs on FSSAI expiry gating and FEFO shippability checks (F4).
 */
export function getTodayIstIso(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now); // YYYY-MM-DD
}

export function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + days * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Computes Indian Financial Year string (e.g. "26-27" for April 2026 – March 2027) in IST.
 */
export function getIndianFiscalYearCode(now: Date = new Date()): string {
  const istIso = getTodayIstIso(now);
  const year = Number(istIso.slice(0, 4));
  const month = Number(istIso.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}
