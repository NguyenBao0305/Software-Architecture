/** Đồng hồ theo port của TV1: `now()` và `isTrusted()`. */
export interface ClockPort {
  now(): Date;
  isTrusted(): boolean;
}

/** Đồng hồ theo hợp đồng QR của TV4: giây Unix và cờ tin cậy. */
export interface QrClock {
  read(): { nowSeconds: number; trusted: boolean };
}

export function fixedClock(at: Date, trusted = true): ClockPort {
  const time = at.getTime();
  return {
    now: () => new Date(time),
    isTrusted: () => trusted,
  };
}

export function toQrClock(port: ClockPort): QrClock {
  return {
    read() {
      const ms = port.now().getTime();
      if (!Number.isFinite(ms)) return { nowSeconds: 0, trusted: false };
      return { nowSeconds: Math.floor(ms / 1000), trusted: port.isTrusted() };
    },
  };
}

export function toClockPort(clock: QrClock): ClockPort {
  return {
    now() {
      const { nowSeconds } = clock.read();
      if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) return new Date(NaN);
      return new Date(nowSeconds * 1000);
    },
    isTrusted() {
      const reading = clock.read();
      return reading.trusted === true && Number.isSafeInteger(reading.nowSeconds) && reading.nowSeconds >= 0;
    },
  };
}
