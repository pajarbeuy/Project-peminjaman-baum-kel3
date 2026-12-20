import { ForbiddenException, Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

export interface ApprovalLetterPayload {
  requestId: string;
  tanggalMulai: string;
  durasiHari: number;
  keperluan: string;
  unitKerja: string;
  penanggungJawab: string;
  kontakPeminjam: string;
  approvedAt: Date;
  approverName: string;
  peminjam: {
    namaLengkap: string;
    nim: string | null;
    namaFakultas: string | null;
    namaProgram: string | null;
  } | null;
  ruang: { kode: string; lantai: number; nomor: number } | null;
  laboratorium: { kode: string; nama: string; pengelola: string | null } | null;
  barang: Array<{
    kode: string | null;
    nama: string | null;
    kategori: string | null;
    jumlah: number;
  }>;
}

@Injectable()
export class ApprovalLetterPdfService {
  private readonly lettersDir = resolve(
    process.cwd(),
    'storage',
    'private',
    'approval-letters',
  );

  async generateBuffer(payload: ApprovalLetterPayload): Promise<Buffer> {
    return new Promise((resolvePromise, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        info: {
          Title: `Surat Persetujuan Peminjaman ${payload.requestId}`,
          Author: 'BAUM UKRI',
          Subject: 'Surat Persetujuan Peminjaman Sarana dan Prasarana',
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolvePromise(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('UNIVERSITAS KEBANGSAAN REPUBLIK INDONESIA (UKRI)', {
          align: 'center',
        });
      doc
        .font('Helvetica')
        .fontSize(10)
        .text('BIRO ADMINISTRASI UMUM DAN KEPEGAWAIAN (BAUM)', {
          align: 'center',
        });
      doc.moveDown(0.5);
      doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
      doc.moveDown(1);

      doc
        .font('Helvetica-Bold')
        .fontSize(12)
        .text('SURAT PERSETUJUAN PEMINJAMAN SARANA DAN PRASARANA', {
          align: 'center',
        });
      doc.moveDown(0.4);
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .text(`Nomor Referensi: BAUM-UKRI/${payload.requestId}`, {
          align: 'center',
        });
      doc.moveDown(1);

      doc
        .font('Helvetica')
        .fontSize(10)
        .text(
          'Berdasarkan hasil verifikasi Tata Usaha Fakultas dan persetujuan Kepala Bagian Umum, permohonan peminjaman sarana dan prasarana berikut dinyatakan DISETUJUI:',
        );
      doc.moveDown(0.8);

      const line = (label: string, value: string) => {
        doc.font('Helvetica-Bold').text(`${label}: `, { continued: true });
        doc.font('Helvetica').text(value);
      };

      line('Nama Peminjam', payload.peminjam?.namaLengkap ?? '-');
      line('NIM', payload.peminjam?.nim ?? '-');
      line('Fakultas / Prodi', `${payload.peminjam?.namaFakultas ?? '-'} / ${payload.peminjam?.namaProgram ?? '-'}`);
      line('Unit Kerja', payload.unitKerja);
      line('Penanggung Jawab', payload.penanggungJawab);
      line('Kontak Peminjam', payload.kontakPeminjam);
      line('Tanggal Pelaksanaan', `${payload.tanggalMulai} (${payload.durasiHari} hari)`);
      line('Keperluan', payload.keperluan);

      if (payload.ruang) {
        line(
          'Sarana (Ruang)',
          `Ruang ${payload.ruang.kode} (Lantai ${payload.ruang.lantai}, Nomor ${payload.ruang.nomor})`,
        );
      } else if (payload.laboratorium) {
        line(
          'Sarana (Laboratorium)',
          `${payload.laboratorium.nama} (${payload.laboratorium.kode})`,
        );
      }

      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').text('Daftar Barang Inventaris:');
      if (!payload.barang.length) {
        doc.font('Helvetica').text('- Tidak ada barang inventaris.');
      } else {
        payload.barang.forEach((item, index) => {
          doc
            .font('Helvetica')
            .text(
              `${index + 1}. ${item.nama ?? '-'} [${item.kode ?? '-'}] - ${item.jumlah} unit (${item.kategori ?? '-'})`,
            );
        });
      }

      doc.moveDown(1.2);
      line('Status Keputusan', 'DISETUJUI');
      line('Disetujui Oleh', `${payload.approverName} (Kepala Bagian Umum)`);
      line('Waktu Persetujuan', payload.approvedAt.toISOString());
      line('Tembusan', 'Kepala Biro Umum dan Kepegawaian (Diketahui)');

      doc.moveDown(1);
      doc
        .font('Helvetica-Oblique')
        .fontSize(8.5)
        .text(
          'Dokumen ini diterbitkan secara otomatis oleh Sistem Informasi Peminjaman BAUM UKRI dan hanya dapat diunduh oleh pihak berwenang.',
        );

      doc.end();
    });
  }

  async generateAndSave(payload: ApprovalLetterPayload): Promise<Buffer> {
    const filePath = this.resolveLetterPath(payload.requestId);
    const buffer = await this.generateBuffer(payload);
    await mkdir(this.lettersDir, { recursive: true });
    await writeFile(filePath, buffer);
    return buffer;
  }

  async readExisting(requestId: string): Promise<Buffer | null> {
    const filePath = this.resolveLetterPath(requestId);
    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) return null;
      return await readFile(filePath);
    } catch {
      return null;
    }
  }

  private resolveLetterPath(requestId: string): string {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
      throw new ForbiddenException('ID pengajuan untuk surat PDF tidak valid.');
    }
    const target = resolve(
      join('storage', 'private', 'approval-letters', `${requestId}.pdf`),
    );
    if (!target.startsWith(`${this.lettersDir}${sep}`)) {
      throw new ForbiddenException('Lokasi surat PDF tidak valid.');
    }
    return target;
  }
}
