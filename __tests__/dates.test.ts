import { addDays, addMonths, daysBetween, formatDateShort, isValidISODate, parseDateInput, todayISO } from '../src/domain/dates';

describe('dates', () => {
  it('validates ISO dates', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-2-3')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
  });
  it('adds days across months and years', () => {
    expect(addDays('2026-12-25', 7)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('adds months clamping to month end and keeping the anchor day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 2)).toBe('2026-03-31');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });
  it('computes days between', () => {
    expect(daysBetween('2026-12-01', '2026-12-11')).toBe(10);
    expect(daysBetween('2026-12-11', '2026-12-01')).toBe(-10);
  });
  it('todayISO uses the local calendar date', () => {
    expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
  it('throws on invalid input', () => {
    expect(() => addDays('nope', 1)).toThrow();
  });
});

describe('parseDateInput', () => {
  it.each([
    ['2026-12-23', '2026-12-23'], ['23/12', '2026-12-23'], ['23/12/2026', '2026-12-23'], ['23-12-26', '2026-12-23'], ['5/1', '2027-01-05'],
    ['10/12', '2026-12-10'], ['9/12', '2027-12-09'], ['29/2', null], ['29/2/2028', '2028-02-29'], ['31/4', null], ['32/1', null], ['hola', null], ['', null], ['23/12/202', null],
  ])('%s -> %s (today 2026-12-10)', (s, out) => expect(parseDateInput(s, '2026-12-10')).toBe(out));
  it('formatDateShort', () => expect(formatDateShort('2026-01-05')).toBe('05/01/2026'));
});
