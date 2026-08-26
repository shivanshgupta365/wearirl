export class OneEuro {
  private previousX: number | null = null;
  private previousDx = 0;
  private previousTime: number | null = null;

  constructor(
    private minCutoff = 1,
    private beta = 0.007,
    private dCutoff = 1,
  ) {}

  reset(): void {
    this.previousX = null;
    this.previousDx = 0;
    this.previousTime = null;
  }

  filter(x: number, timeSeconds: number): number {
    if (this.previousX === null || this.previousTime === null) {
      this.previousX = x;
      this.previousTime = timeSeconds;
      return x;
    }
    const dt = Math.max(1e-4, timeSeconds - this.previousTime);
    const derivative = (x - this.previousX) / dt;
    const derivativeAlpha = this.alpha(this.dCutoff, dt);
    this.previousDx = this.exponential(derivative, this.previousDx, derivativeAlpha);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.previousDx);
    const value = this.exponential(x, this.previousX, this.alpha(cutoff, dt));
    this.previousX = value;
    this.previousTime = timeSeconds;
    return value;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  private exponential(value: number, previous: number, alpha: number): number {
    return alpha * value + (1 - alpha) * previous;
  }
}
