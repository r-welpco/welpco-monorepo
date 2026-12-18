import { assertSchedule, scheduledTimeToUtcMs, serviceTimeZone } from './booking-schedule-time';

describe('scheduledTimeToUtcMs', () => {
  it('converts a negative UTC offset to the correct UTC instant', () => {
    expect(scheduledTimeToUtcMs('2026-06-20', '09:30', -240)).toBe(
      Date.parse('2026-06-20T13:30:00.000Z'),
    );
  });

  it('converts a positive UTC offset to the correct UTC instant', () => {
    expect(scheduledTimeToUtcMs('2026-06-20', '09:30', 60)).toBe(
      Date.parse('2026-06-20T08:30:00.000Z'),
    );
  });

  it('uses an IANA timezone across the spring DST transition', () => {
    expect(scheduledTimeToUtcMs('2026-03-08', '09:30', -300, 'America/Toronto')).toBe(
      Date.parse('2026-03-08T13:30:00.000Z'),
    );
  });

  it('uses an IANA timezone across the fall DST transition', () => {
    expect(scheduledTimeToUtcMs('2026-11-01', '09:30', -240, 'America/Toronto')).toBe(
      Date.parse('2026-11-01T14:30:00.000Z'),
    );
  });
});

describe('service schedules', () => {
  beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date('2026-03-07T18:00Z')); });
  afterEach(() => { jest.useRealTimers(); });

  it('uses service time, including the offset on the visit date', () => {
    const zone = serviceTimeZone('QC', 'America/Vancouver');
    expect(assertSchedule('2026-03-07', '14:00', '15:00', 60, zone)).toBe(-300);
    expect(assertSchedule('2026-03-08', '14:00', '15:00', 60, zone)).toBe(-240);
  });

  it.each([
    ['2026-03-07', '12:00', '13:00', 60],
    ['2026-03-08', '02:15', '03:15', 60],
    ['2026-11-01', '00:30', '02:30', 120],
    ['2026-03-09', '09:00', '12:00', 60],
    ['2026-03-09', '19:00', '25:00', 360],
    ['2026-02-30', '09:00', '10:00', 60],
  ] as const)('rejects invalid windows %s %s', (date, start, end, duration) => {
    expect(() => assertSchedule(date, start, end, duration, 'America/Toronto')).toThrow();
  });
});
