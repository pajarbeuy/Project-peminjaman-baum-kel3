import { LoanRequestStatus } from '../enums/loan-request-status.enum';
import { evaluateLoanWaitSla } from './loan-wait-sla.util';

describe('evaluateLoanWaitSla', () => {
  const originalEnv = process.env.LOAN_WAIT_SLA_HOURS;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.LOAN_WAIT_SLA_HOURS;
    } else {
      process.env.LOAN_WAIT_SLA_HOURS = originalEnv;
    }
  });

  it('menandai pengajuan menunggu yang melewati batas 24 jam default', () => {
    delete process.env.LOAN_WAIT_SLA_HOURS;
    const now = new Date('2026-12-20T12:00:00.000Z');
    const updatedAt = new Date('2026-12-19T10:00:00.000Z'); // 26 jam lalu

    expect(
      evaluateLoanWaitSla(
        { status: LoanRequestStatus.DIAJUKAN, updatedAt },
        now,
      ),
    ).toEqual({
      melewatiBatasWaktuTunggu: true,
      durasiMenungguJam: 26,
      batasWaktuTungguJam: 24,
    });
  });

  it('tidak menandai pengajuan menunggu yang masih di bawah batas waktu', () => {
    process.env.LOAN_WAIT_SLA_HOURS = '48';
    const now = new Date('2026-12-20T12:00:00.000Z');
    const updatedAt = new Date('2026-12-19T12:00:00.000Z'); // 24 jam lalu

    expect(
      evaluateLoanWaitSla(
        { status: LoanRequestStatus.DIVERIFIKASI_TU, updatedAt },
        now,
      ),
    ).toEqual({
      melewatiBatasWaktuTunggu: false,
      durasiMenungguJam: 24,
      batasWaktuTungguJam: 48,
    });
  });

  it('tidak menandai status non-menunggu (DISETUJUI/DIKELUARKAN/SELESAI)', () => {
    const now = new Date('2026-12-25T12:00:00.000Z');
    const updatedAt = new Date('2026-12-01T12:00:00.000Z');

    for (const status of [
      LoanRequestStatus.DISETUJUI,
      LoanRequestStatus.DIKELUARKAN,
      LoanRequestStatus.SELESAI,
      LoanRequestStatus.DITOLAK,
    ]) {
      expect(evaluateLoanWaitSla({ status, updatedAt }, now)).toEqual({
        melewatiBatasWaktuTunggu: false,
        durasiMenungguJam: 0,
        batasWaktuTungguJam: 24,
      });
    }
  });
});
