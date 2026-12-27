import { describe, expect, it } from 'vitest';
import {
  evaluateSeasonalWindow,
  formatIsoDateShort,
  formatSeasonalWindowRange,
  getActiveIndianSeason,
  isProductOrderableBySeason,
} from './seasonal';

describe('Seasonal Product Window rules', () => {
  it('treats non-seasonal products as YEAR_ROUND and always orderable', () => {
    const res = evaluateSeasonalWindow({ isSeasonal: false }, '2026-12-27');
    expect(res.isSeasonal).toBe(false);
    expect(res.status).toBe('YEAR_ROUND');
    expect(res.isOrderable).toBe(true);
    expect(res.badgeLabel).toBeNull();
    expect(res.closedCtaLabel).toBeNull();
  });

  it('marks seasonal product UPCOMING before seasonStartsOn and blocks ordering', () => {
    const res = evaluateSeasonalWindow(
      {
        isSeasonal: true,
        seasonLabel: 'Summer Harvest · Apr – Jun',
        seasonStartsOn: '2027-04-15',
        seasonEndsOn: '2027-06-20',
        estimatedDispatchDate: '2027-04-18',
      },
      '2026-12-27',
    );
    expect(res.status).toBe('UPCOMING');
    expect(res.isOrderable).toBe(false);
    expect(res.badgeLabel).toBe('Summer Harvest · Apr – Jun');
    expect(res.windowRangeLabel).toBe('Apr 15 – Jun 20, 2027');
    expect(res.closedCtaLabel).toBe('Opens Apr 15');
    expect(res.statusMessage).toContain('Apr 15, 2027');
    expect(res.statusMessage).toContain('Apr 18, 2027');
  });

  it('allows ordering inclusively on both seasonStartsOn and seasonEndsOn', () => {
    const mango = {
      isSeasonal: true,
      seasonStartsOn: '2027-04-15',
      seasonEndsOn: '2027-06-20',
    };
    const onStart = evaluateSeasonalWindow(mango, '2027-04-15');
    const inMiddle = evaluateSeasonalWindow(mango, '2027-05-10');
    const onEnd = evaluateSeasonalWindow(mango, '2027-06-20');

    expect(onStart.status).toBe('IN_SEASON');
    expect(onStart.isOrderable).toBe(true);
    expect(onStart.badgeLabel).toBe('Seasonal · Apr 15 – Jun 20');
    expect(inMiddle.status).toBe('IN_SEASON');
    expect(onEnd.status).toBe('IN_SEASON');
    expect(onEnd.isOrderable).toBe(true);
  });

  it('marks seasonal product ENDED the day after seasonEndsOn and blocks ordering', () => {
    const mango = {
      isSeasonal: true,
      seasonLabel: 'Summer Harvest · Apr – Jun',
      seasonStartsOn: '2027-04-15',
      seasonEndsOn: '2027-06-20',
    };
    const res = evaluateSeasonalWindow(mango, '2027-06-21');
    expect(res.status).toBe('ENDED');
    expect(res.isOrderable).toBe(false);
    expect(res.closedCtaLabel).toBe('Season Ended');
    expect(res.statusMessage).toContain('Jun 20, 2027');
    expect(isProductOrderableBySeason(mango, '2027-06-21')).toBe(false);
  });

  it('fails closed when isSeasonal is true but dates are missing', () => {
    const res = evaluateSeasonalWindow(
      { isSeasonal: true, seasonStartsOn: null, seasonEndsOn: null },
      '2027-05-01',
    );
    expect(res.isOrderable).toBe(false);
    expect(res.status).toBe('ENDED');
  });

  it('formats cross-year date ranges clearly', () => {
    expect(formatIsoDateShort('2026-11-15')).toBe('Nov 15');
    expect(formatIsoDateShort('2026-11-15', { includeYear: true })).toBe('Nov 15, 2026');
    expect(formatSeasonalWindowRange('2026-11-15', '2027-02-20')).toBe('Nov 15, 2026 – Feb 20, 2027');
  });

  it('resolves the active Indian harvest season accurately across all 12 months', () => {
    expect(getActiveIndianSeason('2026-11-01')).toBe('winter');
    expect(getActiveIndianSeason('2026-12-27')).toBe('winter');
    expect(getActiveIndianSeason('2027-02-28')).toBe('winter');
    expect(getActiveIndianSeason('2027-03-01')).toBe('summer');
    expect(getActiveIndianSeason('2027-05-15')).toBe('summer');
    expect(getActiveIndianSeason('2027-06-30')).toBe('summer');
    expect(getActiveIndianSeason('2027-07-01')).toBe('monsoon');
    expect(getActiveIndianSeason('2027-10-31')).toBe('monsoon');
  });
});
