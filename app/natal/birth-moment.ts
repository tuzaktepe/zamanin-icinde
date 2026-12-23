export type BirthMomentInput = {
  year: number;
  month: number;
  day: number;
  time: string;
  timeZoneId: string;
};

const timeZoneValidity = new Map<string, boolean>();

export function isValidTimeZoneId(timeZoneId: string) {
  if (typeof timeZoneId !== "string" || !timeZoneId.trim()) return false;
  const cached = timeZoneValidity.get(timeZoneId);
  if (cached !== undefined) return cached;
  let valid = true;
  try { new Intl.DateTimeFormat("en-US", { timeZone: timeZoneId }).format(0); }
  catch { valid = false; }
  timeZoneValidity.set(timeZoneId, valid);
  return valid;
}

function utcMilliseconds(year: number, month: number, day: number, hour: number, minute: number, second: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

function zonedParts(epochMilliseconds: number, timeZoneId: string) {
  const values: Record<string, number> = {};
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZoneId,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(epochMilliseconds));
  for (const part of parts) if (part.type !== "literal") values[part.type] = Number(part.value);
  return values as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

function offsetAt(epochMilliseconds: number, timeZoneId: string) {
  const parts = zonedParts(epochMilliseconds, timeZoneId);
  return utcMilliseconds(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second) - Math.trunc(epochMilliseconds / 1000) * 1000;
}

export function normalizeBirthMoment(input: BirthMomentInput): Date {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(input.time);
  if (!match) throw new Error("Doğum saati HH:mm biçiminde olmalıdır.");
  if (!Number.isInteger(input.year) || !Number.isInteger(input.month) || !Number.isInteger(input.day)) throw new Error("Doğum tarihi eksik.");
  if (!isValidTimeZoneId(input.timeZoneId)) throw new Error("Doğum yerinin saat dilimi geçersiz.");

  const desired = { year: input.year, month: input.month, day: input.day, hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3] ?? 0) };
  const wallClock = utcMilliseconds(desired.year, desired.month, desired.day, desired.hour, desired.minute, desired.second);
  const offsets = new Set<number>();
  for (let delta = -48 * 60 * 60 * 1000; delta <= 48 * 60 * 60 * 1000; delta += 6 * 60 * 60 * 1000) {
    offsets.add(offsetAt(wallClock + delta, input.timeZoneId));
  }
  const candidates = [...offsets]
    .map((offset) => wallClock - offset)
    .filter((candidate, index, values) => values.indexOf(candidate) === index)
    .filter((candidate) => {
      const actual = zonedParts(candidate, input.timeZoneId);
      return Object.keys(desired).every((key) => actual[key as keyof typeof actual] === desired[key as keyof typeof desired]);
    })
    .sort((a, b) => a - b);
  if (!candidates.length) throw new Error("Bu yerel saat, tarihsel saat dilimi kurallarında mevcut değil.");
  if (candidates.length > 1) throw new Error("Bu yerel saat, tarihsel saat dilimi kurallarında birden fazla ana karşılık geliyor.");
  return new Date(candidates[0]);
}
