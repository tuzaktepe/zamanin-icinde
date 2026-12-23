import { Body } from "astronomy-engine";
import { longitudeSpeed } from "../astro.ts";
import { shortestAngleDelta } from "./angle-utils.ts";
import type { MotionDirection, SpeedTrend } from "./types.ts";

export type MotionThreshold = {
  sampleIntervalDays: number;
  stationaryThreshold: number;
  speedTrendThreshold: number;
};

export const MOTION_THRESHOLDS: Readonly<Record<string, MotionThreshold>> = {
  [Body.Sun]: { sampleIntervalDays: 0.5, stationaryThreshold: 0.01, speedTrendThreshold: 0.0005 },
  [Body.Moon]: { sampleIntervalDays: 0.125, stationaryThreshold: 0.05, speedTrendThreshold: 0.015 },
  [Body.Mercury]: { sampleIntervalDays: 0.25, stationaryThreshold: 0.025, speedTrendThreshold: 0.006 },
  [Body.Venus]: { sampleIntervalDays: 0.35, stationaryThreshold: 0.012, speedTrendThreshold: 0.0025 },
  [Body.Mars]: { sampleIntervalDays: 0.5, stationaryThreshold: 0.008, speedTrendThreshold: 0.0012 },
  [Body.Jupiter]: { sampleIntervalDays: 1, stationaryThreshold: 0.003, speedTrendThreshold: 0.0003 },
  [Body.Saturn]: { sampleIntervalDays: 1, stationaryThreshold: 0.0015, speedTrendThreshold: 0.00015 },
  [Body.Uranus]: { sampleIntervalDays: 2, stationaryThreshold: 0.0008, speedTrendThreshold: 0.00006 },
  [Body.Neptune]: { sampleIntervalDays: 2, stationaryThreshold: 0.0005, speedTrendThreshold: 0.00004 },
  [Body.Pluto]: { sampleIntervalDays: 2, stationaryThreshold: 0.0004, speedTrendThreshold: 0.000035 },
};

const DAY = 86_400_000;

export type MotionAnalysis = {
  speedDegPerDay: number;
  speedMagnitudeChange: number;
  speedTrend: SpeedTrend;
  motionDirection: MotionDirection;
  isRetrograde: boolean;
  isStationary: boolean;
};

export function centralAngularSpeed(beforeLongitude: number, afterLongitude: number, halfIntervalDays: number) {
  return shortestAngleDelta(afterLongitude, beforeLongitude) / (2 * halfIntervalDays);
}

export function classifyMotion(
  speedDegPerDay: number,
  magnitudeChange: number,
  thresholds: Pick<MotionThreshold, "stationaryThreshold" | "speedTrendThreshold">,
  previousTrend: SpeedTrend = "steady",
): MotionAnalysis {
  const isStationary = Math.abs(speedDegPerDay) < thresholds.stationaryThreshold;
  const motionDirection: MotionDirection = isStationary ? "stationary" : speedDegPerDay < 0 ? "retrograde" : "direct";
  const hysteresisThreshold = previousTrend === "steady" ? thresholds.speedTrendThreshold : thresholds.speedTrendThreshold * 0.6;
  let speedTrend: SpeedTrend = "steady";
  if (!isStationary) {
    if (magnitudeChange > hysteresisThreshold) speedTrend = "accelerating";
    else if (magnitudeChange < -hysteresisThreshold) speedTrend = "slowing";
    else if (previousTrend !== "steady") speedTrend = previousTrend;
  }
  return {
    speedDegPerDay,
    speedMagnitudeChange: magnitudeChange,
    speedTrend,
    motionDirection,
    // Direction is physical. Stationary is a display band around the turn.
    isRetrograde: speedDegPerDay < 0,
    isStationary,
  };
}

export function analyzePlanetMotion(body: Body, date: Date, previousTrend: SpeedTrend = "steady", speedPerHour = longitudeSpeed(body, date)): MotionAnalysis {
  const thresholds = MOTION_THRESHOLDS[body];
  if (!thresholds) throw new Error(`Hareket eşiği tanımlanmayan gök cismi: ${body}`);
  const offset = thresholds.sampleIntervalDays * DAY;
  const currentSpeed = speedPerHour * 24;
  const previousSpeed = longitudeSpeed(body, new Date(date.getTime() - offset)) * 24;
  const nextSpeed = longitudeSpeed(body, new Date(date.getTime() + offset)) * 24;
  const magnitudeChange = (Math.abs(nextSpeed) - Math.abs(previousSpeed)) / (2 * thresholds.sampleIntervalDays);
  return classifyMotion(currentSpeed, magnitudeChange, thresholds, previousTrend);
}

export function motionStatusLabel(analysis: Pick<MotionAnalysis, "motionDirection" | "speedTrend">) {
  if (analysis.motionDirection === "stationary") return "Durağan";
  const direction = analysis.motionDirection === "retrograde" ? "Retro" : "Direkt";
  if (analysis.speedTrend === "accelerating") return `${direction} · Hızlanıyor`;
  if (analysis.speedTrend === "slowing") return `${direction} · Yavaşlıyor`;
  return direction;
}
