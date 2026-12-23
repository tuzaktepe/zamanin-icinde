export const DAILY_SNAPSHOT_CONFIG = {
  nearbyTimeDays: 7,
  birthdayWeekDays: 7,
  eclipseNearbyDays: 30,
  moonPhaseNearbyDays: 3,
  retroTurnNearbyDays: 14,
  ingressNearbyDays: 14,
  maxShareAstroItems: 4,
} as const;

export const DAILY_ASTRO_PRIORITY = {
  eclipseToday: 1000,
  eclipseNearby: 900,
  moonToday: 800,
  moonNearby: 700,
  retroToday: 600,
  stationaryToday: 550,
  retroNearby: 500,
  ingress: 400,
  retroSummary: 100,
} as const;
