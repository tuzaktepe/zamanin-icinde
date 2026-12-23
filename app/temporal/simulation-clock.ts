export type SimulationSpeed = "realtime" | "hour" | "day" | "week";
export type InstantRange = { min: number; max: number };

export const SIMULATION_RATES: Readonly<Record<SimulationSpeed, number>> = {
  realtime: 1, hour: 3_600, day: 86_400, week: 604_800,
};
export const SIMULATION_SPEED_LABELS: Readonly<Record<SimulationSpeed, string>> = {
  realtime: "Gerçek zaman", hour: "1 saat/sn", day: "1 gün/sn", week: "7 gün/sn",
};

/** The existing Planetarium clock, shared explicitly by its consumers.
 * Epoch milliseconds are astronomical instants; tick's argument is elapsed-clock time.
 * No application clock, Date global, storage or timezone is changed here.
 */
export class SimulationClock {
  private simulatedTime: number;
  private lastRealTime: number | null = null;
  private playing = true;
  private live: boolean;
  private speed: SimulationSpeed;
  private readonly nowProvider: () => number;
  private readonly range?: InstantRange;

  constructor(options: { date?: Date; speed?: SimulationSpeed; nowProvider?: () => number; live?: boolean; range?: InstantRange } = {}) {
    this.nowProvider = options.nowProvider ?? Date.now;
    this.range = options.range;
    this.simulatedTime = this.validate((options.date ?? new Date(this.nowProvider())).getTime());
    this.speed = options.speed ?? "realtime";
    this.live = (options.live ?? !options.date) && this.speed === "realtime";
  }

  private validate(instant: number) {
    if (!Number.isFinite(instant) || !Number.isFinite(+new Date(instant))) throw new RangeError("Geçersiz simülasyon zamanı.");
    if (this.range && (instant < this.range.min || instant > this.range.max)) throw new RangeError("Tarih desteklenen simülasyon aralığının dışında.");
    return instant;
  }
  private bound(instant: number) {
    if (!this.range) return instant;
    const bounded = Math.max(this.range.min, Math.min(this.range.max, instant));
    if (bounded !== instant) { this.playing = false; this.live = false; }
    return bounded;
  }
  getRealNow() { return this.nowProvider(); }
  getSimulationTime() { return this.simulatedTime; }
  isLive() { return this.live; }
  isPlaying() { return this.playing; }
  getSpeed() { return this.speed; }
  getPlaybackRate() { return SIMULATION_RATES[this.speed]; }

  tick(realTime = this.nowProvider()) {
    const elapsed = this.lastRealTime === null ? 0 : Math.max(0, realTime - this.lastRealTime);
    this.lastRealTime = realTime;
    if (this.playing) this.simulatedTime = this.bound(this.live ? this.nowProvider() : this.simulatedTime + elapsed * this.getPlaybackRate());
    return new Date(this.simulatedTime);
  }
  setPlaying(playing: boolean, realTime = this.nowProvider()) {
    this.tick(realTime);
    this.playing = playing;
    if (!playing) this.live = false;
    this.lastRealTime = realTime;
  }
  startPlayback(realTime = this.nowProvider()) { this.setPlaying(true, realTime); }
  pausePlayback(realTime = this.nowProvider()) { this.setPlaying(false, realTime); }
  setSpeed(speed: SimulationSpeed, realTime = this.nowProvider()) {
    this.tick(realTime);
    this.speed = speed;
    if (speed !== "realtime") this.live = false;
    // Selecting 1x retains the selected instant. Only jumpToNow enters live mode.
    this.lastRealTime = realTime;
  }
  jumpToNow(realTime = this.nowProvider()) {
    this.simulatedTime = this.validate(this.nowProvider());
    this.lastRealTime = realTime;
    this.speed = "realtime";
    this.playing = true;
    this.live = true;
    return new Date(this.simulatedTime);
  }
  resetNow(realTime = this.nowProvider()) { return this.jumpToNow(realTime); }
  setSimulationTime(instant: number, realTime = this.nowProvider()) {
    this.simulatedTime = this.validate(instant);
    this.lastRealTime = realTime;
    this.live = false;
    this.playing = false;
    return new Date(this.simulatedTime);
  }
  setDate(date: Date, realTime = this.nowProvider()) { return this.setSimulationTime(+date, realTime); }
  stepTime(milliseconds: number, realTime = this.nowProvider()) {
    if (!Number.isFinite(milliseconds)) throw new RangeError("Geçersiz zaman adımı.");
    this.tick(realTime);
    return this.setSimulationTime(this.bound(this.simulatedTime + milliseconds), realTime);
  }
  shift(direction: -1 | 1, realTime = this.nowProvider()) {
    const step = this.speed === "week" ? 7 * 86_400_000 : this.speed === "realtime" || this.speed === "hour" ? 3_600_000 : 86_400_000;
    return this.stepTime(direction * step, realTime);
  }
  suspend(realTime = this.nowProvider()) {
    this.tick(realTime);
    this.lastRealTime = null;
  }
}
