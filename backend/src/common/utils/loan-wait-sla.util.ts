import { LoanRequestStatus } from '../enums/loan-request-status.enum';

const DEFAULT_WAIT_SLA_HOURS = 24;
const MS_PER_HOUR = 3_600_000;

export const WAITING_LOAN_STATUSES = new Set<LoanRequestStatus>([
  LoanRequestStatus.DIAJUKAN,
  LoanRequestStatus.DIVERIFIKASI_TU,
  LoanRequestStatus.DIPROSES_BAUM,
]);

export interface LoanWaitSlaResult {
  melewatiBatasWaktuTunggu: boolean;
  durasiMenungguJam: number;
  batasWaktuTungguJam: number;
}

/**
 * Mengambil ambang batas waktu tunggu (dalam jam) dari env LOAN_WAIT_SLA_HOURS,
 * default 24 jam jika tidak dikonfigurasi atau tidak valid.
 */
export function getWaitSlaHours(): number {
  const configured = Number(process.env.LOAN_WAIT_SLA_HOURS);
  if (Number.isFinite(configured) && configured > 0) {
    return configured;
  }
  return DEFAULT_WAIT_SLA_HOURS;
}

/**
 * Mengevaluasi apakah pengajuan yang sedang menunggu persetujuan
 * sudah melewati batas waktu tunggu sejak perubahan status terakhir.
 */
export function evaluateLoanWaitSla(
  request: {
    status: LoanRequestStatus;
    updatedAt?: Date | string | null;
    createdAt?: Date | string | null;
  },
  now: Date = new Date(),
): LoanWaitSlaResult {
  const batasWaktuTungguJam = getWaitSlaHours();

  if (!WAITING_LOAN_STATUSES.has(request.status)) {
    return {
      melewatiBatasWaktuTunggu: false,
      durasiMenungguJam: 0,
      batasWaktuTungguJam,
    };
  }

  const anchor = request.updatedAt ?? request.createdAt;
  if (!anchor) {
    return {
      melewatiBatasWaktuTunggu: false,
      durasiMenungguJam: 0,
      batasWaktuTungguJam,
    };
  }

  const anchorMs = new Date(anchor).getTime();
  if (Number.isNaN(anchorMs)) {
    return {
      melewatiBatasWaktuTunggu: false,
      durasiMenungguJam: 0,
      batasWaktuTungguJam,
    };
  }

  const elapsedMs = Math.max(0, now.getTime() - anchorMs);
  const durasiMenungguJam = Math.floor(elapsedMs / MS_PER_HOUR);

  return {
    melewatiBatasWaktuTunggu: elapsedMs > batasWaktuTungguJam * MS_PER_HOUR,
    durasiMenungguJam,
    batasWaktuTungguJam,
  };
}
