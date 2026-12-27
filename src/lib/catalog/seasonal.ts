import { getTodayIstIso } from '@/lib/time/ist';

export type SeasonalWindowStatus = 'YEAR_ROUND' | 'IN_SEASON' | 'UPCOMING' | 'ENDED';

export type IndianHarvestSeasonId = 'winter' | 'summer' | 'monsoon';

export interface SeasonalProductFields {
  isSeasonal?: boolean | null;
  seasonLabel?: string | null;
  seasonStartsOn?: string | null;
  seasonEndsOn?: string | null;
  estimatedDispatchDate?: string | null;
}

export interface SeasonalWindowEvaluation {
  isSeasonal: boolean;
  status: SeasonalWindowStatus;
  /** True when customers are allowed to add to cart and check out right now (IST). */
  isOrderable: boolean;
  /** Short badge label, e.g. "Summer Harvest · Apr – Jun" or "Seasonal · Apr 15 – Jun 20". */
  badgeLabel: string | null;
  /** Human-readable window range, e.g. "Apr 15 – Jun 20, 2027". */
  windowRangeLabel: string | null;
  /** Compact CTA label when ordering is closed, e.g. "Opens Apr 15" or "Season Ended". */
  closedCtaLabel: string | null;
  /** Friendly storefront banner message describing the current harvest window state. */
  statusMessage: string | null;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats an ISO date string ("YYYY-MM-DD") without timezone shift.
 */
export function formatIsoDateShort(
  isoDate: string | null | undefined,
  options?: { includeYear?: boolean },
): string {
  if (!isoDate || !ISO_DATE_RE.test(isoDate)) return isoDate ?? '';
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const day = Number(dStr);
  const monthName = SHORT_MONTHS[monthIdx];
  if (!monthName || !Number.isFinite(day) || !Number.isFinite(year)) return isoDate;
  return options?.includeYear ? `${monthName} ${day}, ${year}` : `${monthName} ${day}`;
}

/**
 * Formats a start..end ISO date pair compactly, e.g. "Apr 15 – Jun 20, 2027"
 * or "Nov 15, 2026 – Feb 20, 2027" when spanning calendar years.
 */
export function formatSeasonalWindowRange(
  startsOn: string | null | undefined,
  endsOn: string | null | undefined,
): string | null {
  if (!startsOn || !endsOn || !ISO_DATE_RE.test(startsOn) || !ISO_DATE_RE.test(endsOn)) {
    return null;
  }
  const sameYear = startsOn.slice(0, 4) === endsOn.slice(0, 4);
  const startLabel = formatIsoDateShort(startsOn, { includeYear: !sameYear });
  const endLabel = formatIsoDateShort(endsOn, { includeYear: true });
  return `${startLabel} – ${endLabel}`;
}

/**
 * Evaluates a product's Seasonal Harvest Window strictly against today's IST date (YYYY-MM-DD).
 * Boundaries are inclusive: [seasonStartsOn, seasonEndsOn].
 */
export function evaluateSeasonalWindow(
  product: SeasonalProductFields,
  todayIst: string = getTodayIstIso(),
): SeasonalWindowEvaluation {
  if (!product.isSeasonal) {
    return {
      isSeasonal: false,
      status: 'YEAR_ROUND',
      isOrderable: true,
      badgeLabel: null,
      windowRangeLabel: null,
      closedCtaLabel: null,
      statusMessage: null,
    };
  }

  const startsOn = product.seasonStartsOn?.trim() || null;
  const endsOn = product.seasonEndsOn?.trim() || null;
  const customLabel = product.seasonLabel?.trim() || null;
  const windowRangeLabel = formatSeasonalWindowRange(startsOn, endsOn);

  const badgeLabel =
    customLabel ||
    (startsOn && endsOn
      ? `Seasonal · ${formatIsoDateShort(startsOn)} – ${formatIsoDateShort(endsOn)}`
      : 'Seasonal Harvest');

  // Defensive fail-closed if a seasonal product somehow lacks valid window dates
  if (!startsOn || !endsOn || !ISO_DATE_RE.test(startsOn) || !ISO_DATE_RE.test(endsOn)) {
    return {
      isSeasonal: true,
      status: 'ENDED',
      isOrderable: false,
      badgeLabel,
      windowRangeLabel: null,
      closedCtaLabel: 'Out of Season',
      statusMessage: 'Seasonal harvest window is currently closed.',
    };
  }

  if (todayIst < startsOn) {
    const opensShort = formatIsoDateShort(startsOn);
    const opensFull = formatIsoDateShort(startsOn, { includeYear: true });
    const dispatchNote =
      product.estimatedDispatchDate && ISO_DATE_RE.test(product.estimatedDispatchDate)
        ? ` · Estimated dispatch begins ${formatIsoDateShort(product.estimatedDispatchDate, { includeYear: true })}`
        : '';
    return {
      isSeasonal: true,
      status: 'UPCOMING',
      isOrderable: false,
      badgeLabel,
      windowRangeLabel,
      closedCtaLabel: `Opens ${opensShort}`,
      statusMessage: `Seasonal harvest opens ${opensFull} (until ${formatIsoDateShort(endsOn, { includeYear: true })})${dispatchNote}.`,
    };
  }

  if (todayIst > endsOn) {
    return {
      isSeasonal: true,
      status: 'ENDED',
      isOrderable: false,
      badgeLabel,
      windowRangeLabel,
      closedCtaLabel: 'Season Ended',
      statusMessage: `This seasonal harvest closed on ${formatIsoDateShort(endsOn, { includeYear: true })}. Check back next season.`,
    };
  }

  const endsShort = formatIsoDateShort(endsOn, { includeYear: true });
  const dispatchNote =
    product.estimatedDispatchDate &&
    ISO_DATE_RE.test(product.estimatedDispatchDate) &&
    product.estimatedDispatchDate > todayIst
      ? ` · Dispatches starting ${formatIsoDateShort(product.estimatedDispatchDate, { includeYear: true })}`
      : '';

  return {
    isSeasonal: true,
    status: 'IN_SEASON',
    isOrderable: true,
    badgeLabel,
    windowRangeLabel,
    closedCtaLabel: null,
    statusMessage: `In season now — ordering open until ${endsShort}${dispatchNote}.`,
  };
}

export function isProductOrderableBySeason(
  product: SeasonalProductFields,
  todayIst: string = getTodayIstIso(),
): boolean {
  return evaluateSeasonalWindow(product, todayIst).isOrderable;
}

/**
 * Resolves the active Indian agricultural harvest season for the given IST date.
 * - Winter Harvest: Nov – Feb (months 11, 12, 1, 2)
 * - Summer Harvest: Mar – Jun (months 3, 4, 5, 6)
 * - Monsoon Harvest: Jul – Oct (months 7, 8, 9, 10)
 */
export function getActiveIndianSeason(
  todayIst: string = getTodayIstIso(),
): IndianHarvestSeasonId {
  const month = Number(todayIst.slice(5, 7));
  if (month >= 3 && month <= 6) return 'summer';
  if (month >= 7 && month <= 10) return 'monsoon';
  return 'winter';
}

export const SEASON_LABEL_PRESETS = [
  { label: 'Summer Harvest · Apr – Jun', startMonthDay: '04-01', endMonthDay: '06-30' },
  { label: 'Winter Harvest · Nov – Feb', startMonthDay: '11-01', endMonthDay: '02-28' },
  { label: 'Monsoon Harvest · Jul – Oct', startMonthDay: '07-01', endMonthDay: '10-31' },
] as const;
