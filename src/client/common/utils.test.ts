import { describe, expect, test } from 'bun:test';

import { editableDateStr, formatDate, parseUserDatetime } from './utils';

describe('parseUserDatetime', () => {
  const original = new Date(2020, 0, 1, 8, 30, 15);

  test('reads day, month, year and time', () => {
    expect(parseUserDatetime('6.9.2026 11:16', original)).toEqual(
      new Date(2026, 8, 6, 11, 16, 0)
    );
  });

  test('keeps the original year and time when none is typed', () => {
    expect(parseUserDatetime('6.9.', original)).toEqual(
      new Date(2020, 8, 6, 8, 30, 15)
    );
  });

  test('accepts the last day of the month, leap day included', () => {
    expect(parseUserDatetime('31.12.2026 23:59:59', original)).not.toBeNull();
    expect(parseUserDatetime('29.2.2024', original)).not.toBeNull();
  });

  test.each([
    ['32.1.2026', 'day past the end of the month'],
    ['31.4.2026', 'day past a 30-day month'],
    ['29.2.2026', 'leap day in a common year'],
    ['0.1.2026', 'day zero'],
    ['1.13.2026', 'month thirteen'],
    ['1.0.2026', 'month zero'],
    ['1.1.2026 24:00', 'hour 24'],
    ['1.1.2026 12:60', 'minute 60'],
    ['1.1.2026 12:00:60', 'second 60'],
    ['32.13.2026 99:99', 'everything out of range']
  ])('refuses %s (%s) instead of rolling it over', (input) => {
    expect(parseUserDatetime(input, original)).toBeNull();
  });
});

describe('formatDate', () => {
  test('shows the date in Finnish order with a short offset', () => {
    expect(formatDate('2024:06:01 09:05:00', '+03:00')).toBe(
      '1.6.2024 09:05:00 +3'
    );
  });

  test('accepts a time without seconds', () => {
    expect(formatDate('2024:06:01 09:05')).toBe('1.6.2024 09:05');
  });

  test('names a missing date', () => {
    expect(formatDate('')).toBe('Unknown date');
  });

  test('returns an unreadable date unchanged', () => {
    expect(formatDate('2024', '+03:00')).toBe('2024');
  });
});

describe('editableDateStr', () => {
  test('matches formatDate without the offset', () => {
    expect(editableDateStr('2024:06:01 09:05:00')).toBe('1.6.2024 09:05:00');
  });

  test('is empty for a missing date', () => {
    expect(editableDateStr('')).toBe('');
  });
});
