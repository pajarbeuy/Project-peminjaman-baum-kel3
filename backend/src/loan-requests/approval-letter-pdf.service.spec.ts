import { ForbiddenException } from '@nestjs/common';
import { inflateSync } from 'node:zlib';
import { ApprovalLetterPdfService } from './approval-letter-pdf.service';

function extractPdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const matches = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];
  const parts: string[] = [];
  for (const m of matches) {
    let content = m[1];
    try {
      content = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      // Uncompressed stream
    }
    const hexRuns = [...content.matchAll(/<([0-9a-fA-F]+)>/g)].map((h) =>
      Buffer.from(h[1], 'hex').toString('utf8'),
    );
    parts.push(hexRuns.join(''));
  }
  return parts.join('\n');
}

describe('ApprovalLetterPdfService', () => {
  const service = new ApprovalLetterPdfService();

  it('generates a valid PDF buffer containing official UKRI header and approval details', async () => {
    const buffer = await service.generateBuffer({
      requestId: '550e8400-e29b-41d4-a716-446655440010',
      tanggalMulai: '2026-12-30',
      durasiHari: 2,
      keperluan: 'Seminar Nasional SI',
      unitKerja: 'HIMA SI',
      penanggungJawab: 'Budi Santoso',
      kontakPeminjam: '081234567890',
      approvedAt: new Date('2026-12-19T12:00:00.000Z'),
      approverName: 'Kepala Bagian Umum UKRI',
      peminjam: {
        namaLengkap: 'Mahasiswa SI',
        nim: '2024001001',
        namaFakultas: 'Fakultas Fiksi',
        namaProgram: 'Sistem Informasi',
      },
      ruang: { kode: '6.1', lantai: 6, nomor: 1 },
      laboratorium: null,
      barang: [
        {
          kode: 'BRG-PRO-001',
          nama: 'Proyektor',
          kategori: 'Elektronik',
          jumlah: 2,
        },
      ],
    });

    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(buffer.length).toBeGreaterThan(1000);

    const extracted = extractPdfText(buffer);
    expect(extracted).toContain('SURAT PERSETUJUAN PEMINJAMAN');
    expect(extracted).toContain('550e8400-e29b-41d4-a716-446655440010');
    expect(extracted).toContain('Mahasiswa SI');
    expect(extracted).toContain('Proyektor');
    expect(extracted).toContain('DISETUJUI');
  });

  it('rejects non-UUID requestId to prevent path traversal', async () => {
    await expect(service.readExisting('../secret')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
