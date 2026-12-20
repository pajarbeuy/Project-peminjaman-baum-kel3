import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Lab } from './entities/lab.entity';

@Injectable()
export class LabsService {
  constructor(
    @InjectRepository(Lab)
    private readonly labsRepository: Repository<Lab>,
    private readonly dataSource: DataSource,
  ) {}

  async findAll(date?: string): Promise<Array<Lab & { status: string }>> {
    if (date) {
      return this.findAvailability(date);
    }
    const labs = await this.labsRepository.find({
      where: { isActive: true },
      order: { nama: 'ASC', kode: 'ASC' },
    });
    return labs.map((lab) => ({
      ...lab,
      status: lab.isActive ? 'Tersedia' : 'Tidak Tersedia',
    }));
  }

  async findAvailability(
    date: string,
  ): Promise<Array<Lab & { status: string }>> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ConflictException('Format tanggal harus YYYY-MM-DD.');
    }
    const rows = await this.dataSource.query(
      `SELECT l.*,
        COUNT(CASE WHEN lr.status IN ('DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN')
          AND lr.tanggalMulai <= ?
          AND DATE_ADD(lr.tanggalMulai, INTERVAL lr.durasiHari DAY) > ?
          THEN lr.id END) AS activeBookings
       FROM labs l
       LEFT JOIN loan_requests lr ON lr.labId = l.id
       WHERE l.isActive = 1
       GROUP BY l.id
       ORDER BY l.nama ASC, l.kode ASC`,
      [date, date],
    );

    return rows.map((row: Lab & { activeBookings: string | number }) => {
      const isBooked = Number(row.activeBookings) > 0;
      let status = 'Tersedia';
      if (!row.isActive) {
        status = 'Tidak Tersedia';
      } else if (isBooked) {
        status = 'Sedang Digunakan';
      }
      return {
        id: row.id,
        kode: row.kode,
        nama: row.nama,
        pengelola: row.pengelola,
        isActive: Boolean(row.isActive),
        status,
      };
    });
  }
}
