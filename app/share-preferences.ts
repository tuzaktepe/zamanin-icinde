export type ShareStyle = "zodiac" | "minimal";
export type ShareToggles = {
  moonPhase: boolean;
  retrogrades: boolean;
  moonEvents: boolean;
  eclipses: boolean;
};
export type SharePreferences = { version: 1; style: ShareStyle; toggles: ShareToggles };

export const SHARE_PREFERENCES_KEY = "zi-share-preferences-v1";
export const DEFAULT_SHARE_PREFERENCES: SharePreferences = {
  version: 1,
  style: "zodiac",
  toggles: {
    moonPhase: true,
    retrogrades: true,
    moonEvents: true,
    eclipses: true,
  },
};

const STYLES: ShareStyle[] = ["zodiac", "minimal"];

export function readSharePreferences(raw: string | null): SharePreferences {
  if (!raw) return DEFAULT_SHARE_PREFERENCES;
  try {
    const value = JSON.parse(raw) as Partial<SharePreferences>;
    const style = STYLES.includes(value.style as ShareStyle) ? value.style as ShareStyle : DEFAULT_SHARE_PREFERENCES.style;
    return { version: 1, style, toggles: { ...DEFAULT_SHARE_PREFERENCES.toggles, ...(value.toggles ?? {}) } };
  } catch { return DEFAULT_SHARE_PREFERENCES; }
}

export function writeSharePreferences(storage: Pick<Storage, "setItem">, value: SharePreferences) {
  try { storage.setItem(SHARE_PREFERENCES_KEY, JSON.stringify(value)); } catch { /* Paylaşım yine varsayılanlarla çalışır. */ }
}
