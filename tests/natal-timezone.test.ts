import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBirthMoment } from "../app/natal/birth-moment.ts";

test("historical Europe/Istanbul offset is used for a 1991 birth", () => {
  const result = normalizeBirthMoment({ year: 1991, month: 2, day: 8, time: "02:14", timeZoneId: "Europe/Istanbul" });
  assert.equal(result.toISOString(), "1991-02-08T00:14:00.000Z");
});

test("European daylight saving rules are applied on the birth date", () => {
  const result = normalizeBirthMoment({ year: 2020, month: 7, day: 1, time: "12:00", timeZoneId: "Europe/Berlin" });
  assert.equal(result.toISOString(), "2020-07-01T10:00:00.000Z");
});

test("UTC timezone is stable", () => {
  const result = normalizeBirthMoment({ year: 2001, month: 9, day: 9, time: "01:46:40", timeZoneId: "UTC" });
  assert.equal(result.toISOString(), "2001-09-09T01:46:40.000Z");
});

test("negative historical offset is applied independently of device timezone", () => {
  const result = normalizeBirthMoment({ year: 2020, month: 1, day: 1, time: "12:00", timeZoneId: "America/New_York" });
  assert.equal(result.toISOString(), "2020-01-01T17:00:00.000Z");
});

test("nonexistent DST wall clock time is rejected", () => {
  assert.throws(() => normalizeBirthMoment({ year: 2020, month: 3, day: 29, time: "02:30", timeZoneId: "Europe/Berlin" }), /mevcut değil/);
});

test("ambiguous DST wall clock time is rejected instead of silently choosing an instant", () => {
  assert.throws(() => normalizeBirthMoment({ year: 2020, month: 10, day: 25, time: "02:30", timeZoneId: "Europe/Berlin" }), /birden fazla/);
});

test("half-hour, quarter-hour and date-boundary timezones normalize exactly", () => {
  assert.equal(normalizeBirthMoment({ year: 2020, month: 1, day: 1, time: "12:00", timeZoneId: "Asia/Kolkata" }).toISOString(), "2020-01-01T06:30:00.000Z");
  assert.equal(normalizeBirthMoment({ year: 2020, month: 1, day: 1, time: "12:00", timeZoneId: "Asia/Kathmandu" }).toISOString(), "2020-01-01T06:15:00.000Z");
  assert.equal(normalizeBirthMoment({ year: 2000, month: 1, day: 1, time: "00:30", timeZoneId: "Pacific/Kiritimati" }).toISOString(), "1999-12-31T10:30:00.000Z");
});
