/** At most one running task and one replacement; obsolete completions are discarded. */
export class LatestTask<Input, Output> {
  private revision = 0;
  private running = false;
  private pending: { input: Input; revision: number; done: (value: Output) => void; failed: (error: unknown) => void } | null = null;
  private readonly run: (input: Input) => Promise<Output>;
  constructor(run: (input: Input) => Promise<Output>) { this.run = run; }
  request(input: Input, done: (value: Output) => void, failed: (error: unknown) => void) {
    this.pending = { input, revision: ++this.revision, done, failed };
    void this.drain();
  }
  cancel() { this.revision++; this.pending = null; }
  private async drain() {
    if (this.running || !this.pending) return;
    this.running = true;
    const task = this.pending;
    this.pending = null;
    try {
      const value = await this.run(task.input);
      if (task.revision === this.revision) task.done(value);
    } catch (error) {
      if (task.revision === this.revision) task.failed(error);
    } finally {
      this.running = false;
      void this.drain();
    }
  }
}
