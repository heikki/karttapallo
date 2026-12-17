import { describe, expect, test } from 'bun:test';

import {
  applyHourOffset,
  dateToUtc,
  exifFromLocalEpoch,
  localEpochFromExif,
  secondsToTzOffset,
  tzOffsetHours,
  tzOffsetToSeconds
} from './date-utils';

describe('dateToUtc', () => {
  test('shifts the wall clock back by the offset', () => {
    expect(dateToUtc('2024:06:01 02:30:00', '+03:00')).toBe(
      '2024:05:31 23:30:00'
    );
    expect(dateToUtc('2024:06:01 22:00:00', '-05:30')).toBe(
      '2024:06:02 03:30:00'
    );
  });

  test('returns the date unchanged without a zone or a readable date', () => {
    expect(dateToUtc('2024:06:01 02:30:00', null)).toBe('2024:06:01 02:30:00');
    expect(dateToUtc('', '+03:00')).toBe('');
    expect(dateToUtc('2024', '+03:00')).toBe('2024');
  });
});

describe('applyHourOffset', () => {
  test('moves the wall clock across midnight', () => {
    expect(applyHourOffset('2024:06:01 23:00:00', 2)).toBe(
      '2024:06:02 01:00:00'
    );
    expect(applyHourOffset('2024:06:01 00:30:00', -0.5)).toBe(
      '2024:06:01 00:00:00'
    );
  });

  test('returns the date unchanged for no offset or an unreadable date', () => {
    expect(applyHourOffset('2024:06:01 23:00:00', 0)).toBe(
      '2024:06:01 23:00:00'
    );
    expect(applyHourOffset('x', 1)).toBe('x');
  });
});

describe('offsets', () => {
  test('convert between text, hours and seconds', () => {
    expect(tzOffsetHours('-05:30')).toBe(-5.5);
    expect(tzOffsetHours(null)).toBe(0);
    expect(tzOffsetToSeconds('+03:00')).toBe(10800);
    expect(secondsToTzOffset(-19800)).toBe('-05:30');
  });

  test('local epoch round-trips through EXIF text', () => {
    const epoch = localEpochFromExif('2024:02:29 12:34:56');
    expect(epoch).not.toBeNull();
    expect(exifFromLocalEpoch(epoch!)).toBe('2024:02:29 12:34:56');
    expect(localEpochFromExif('nope')).toBeNull();
  });
});
