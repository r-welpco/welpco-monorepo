import { addDays, daysBetween, seriesContinuesAfter, seriesDates, todayIn } from './booking-series-schedule';

describe('booking series schedule', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-29', 7)).toBe('2027-01-05');
    expect(daysBetween('2026-12-15', '2026-12-29')).toBe(14);
  });

  it('lists weekly dates inside the window', () => {
    expect(seriesDates({ startDate: '2026-12-15', intervalWeeks: 1 }, '2026-12-16', '2027-01-12')).toEqual([
      '2026-12-22',
      '2026-12-29',
      '2027-01-05',
      '2027-01-12',
    ]);
  });

  it('lists every second week', () => {
    expect(seriesDates({ startDate: '2026-12-15', intervalWeeks: 2 }, '2026-12-15', '2027-01-12')).toEqual([
      '2026-12-15',
      '2026-12-29',
      '2027-01-12',
    ]);
  });

  it('stops at the end date', () => {
    expect(
      seriesDates({ startDate: '2026-12-15', intervalWeeks: 1, endDate: '2026-12-29' }, '2026-12-15', '2027-02-01'),
    ).toEqual(['2026-12-15', '2026-12-22', '2026-12-29']);
  });

  it('counts the first visit towards the visit limit', () => {
    expect(
      seriesDates({ startDate: '2026-12-15', intervalWeeks: 1, maxVisits: 2 }, '2026-12-15', '2027-02-01'),
    ).toEqual(['2026-12-15', '2026-12-22']);
  });

  it('knows when the pattern is over', () => {
    const pattern = { startDate: '2026-12-15', intervalWeeks: 1, maxVisits: 2 };
    expect(seriesContinuesAfter(pattern, '2026-12-15')).toBe(true);
    expect(seriesContinuesAfter(pattern, '2026-12-22')).toBe(false);
    expect(seriesContinuesAfter({ startDate: '2026-12-15', intervalWeeks: 1 }, '2027-06-01')).toBe(true);
  });

  it('reads today in the service time zone', () => {
    const lateEvening = new Date('2026-12-16T03:30:00Z');
    expect(todayIn('America/Toronto', lateEvening)).toBe('2026-12-15');
    expect(todayIn(null, lateEvening)).toBe('2026-12-16');
  });
});
