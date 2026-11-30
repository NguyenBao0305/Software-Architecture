export interface HidScannerOptions {
  maxGapMs?: number;
  minLength?: number;
  onScan: (code: string) => void;
}

export class HidScannerBuffer {
  private buf = '';
  private last = 0;
  private readonly maxGap: number;
  private readonly minLength: number;
  private readonly onScan: (code: string) => void;

  constructor(opts: HidScannerOptions) {
    this.maxGap = opts.maxGapMs ?? 60;
    this.minLength = opts.minLength ?? 20;
    this.onScan = opts.onScan;
  }

  feed(key: string, timeMs: number): boolean {
    if (this.buf && timeMs - this.last > this.maxGap) this.buf = '';
    this.last = timeMs;
    if (key === 'Enter') {
      const code = this.buf;
      this.buf = '';
      if (code.length >= this.minLength) {
        this.onScan(code);
        return true;
      }
      return false;
    }
    if (key.length === 1) {
      this.buf += key;
      return this.buf.length > 1;
    }
    return false;
  }

  reset(): void {
    this.buf = '';
  }
}
