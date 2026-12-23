const DEFAULT_SESSION_IDLE_MINUTES = 10;
const MS_PER_MINUTE = 60_000;

/**
 * Mengambil durasi idle timeout sesi (dalam ms) dari env SESSION_IDLE_MINUTES,
 * default 10 menit jika tidak dikonfigurasi.
 */
export function getSessionIdleTimeoutMs(): number {
  const minutes = Number(process.env.SESSION_IDLE_MINUTES);
  if (Number.isFinite(minutes) && minutes > 0) {
    return minutes * MS_PER_MINUTE;
  }
  return DEFAULT_SESSION_IDLE_MINUTES * MS_PER_MINUTE;
}

/**
 * Mengembalikan true jika pengguna tidak memiliki aktivitas melebihi batas idle timeout.
 */
export function isSessionIdleExpired(
  lastActivityAt: Date | string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastActivityAt) {
    return false;
  }
  const lastMs = new Date(lastActivityAt).getTime();
  if (Number.isNaN(lastMs)) {
    return false;
  }
  return now.getTime() - lastMs > getSessionIdleTimeoutMs();
}
