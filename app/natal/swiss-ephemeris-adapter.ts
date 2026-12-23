import { CalculationFlag, HouseSystem, SwissEphemeris } from "@swisseph/browser";
import type { NatalEphemerisAdapter } from "./engine.ts";

export class SwissEphemerisBrowserAdapter implements NatalEphemerisAdapter {
  private readonly swe = new SwissEphemeris();
  private initialization: Promise<void> | null = null;

  initialize() {
    this.initialization ??= this.swe.init().catch((error) => {
      this.initialization = null;
      throw error;
    });
    return this.initialization;
  }

  dateToJulianDay(date: Date) {
    return this.swe.dateToJulianDay(date);
  }

  calculatePosition(julianDay: number, body: number) {
    return this.swe.calculatePosition(julianDay, body, CalculationFlag.MoshierEphemeris | CalculationFlag.Speed);
  }

  calculatePlacidusHouses(julianDay: number, latitude: number, longitude: number) {
    return this.swe.calculateHouses(julianDay, latitude, longitude, HouseSystem.Placidus);
  }

  version() {
    return this.swe.version();
  }
}

let enginePromise: Promise<import("./engine.ts").NatalChartEngine> | null = null;
let sharedAdapter: SwissEphemerisBrowserAdapter | null = null;

export function getSwissEphemerisAdapter() {
  return sharedAdapter ??= new SwissEphemerisBrowserAdapter();
}

export function getNatalChartEngine() {
  enginePromise ??= import("./engine.ts").then(({ NatalChartEngine }) => new NatalChartEngine(getSwissEphemerisAdapter()));
  return enginePromise;
}
