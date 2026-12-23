/** Latest-value coalescing driven by the existing animation loop, not a second clock. */
export class ScrubScheduler {
  private pending: number | null = null;
  private lastPreview = -Infinity;
  enqueue(instant: number) { this.pending = instant; }
  flush(frameTime: number, interval = 100) {
    if (this.pending === null || frameTime - this.lastPreview < interval) return null;
    this.lastPreview = frameTime;
    const instant = this.pending;
    this.pending = null;
    return instant;
  }
  commit(instant: number) { this.cancel(); return instant; }
  cancel() { this.pending = null; this.lastPreview = -Infinity; }
}
