import { ConflictException } from '@nestjs/common';
import { LabsService } from './labs.service';

describe('LabsService', () => {
  let service: LabsService;
  let labsRepo: { find: jest.Mock };
  let dataSource: { query: jest.Mock };

  beforeEach(() => {
    labsRepo = {
      find: jest.fn(),
    };
    dataSource = {
      query: jest.fn(),
    };
    service = new LabsService(labsRepo as never, dataSource as never);
  });

  it('mengembalikan daftar lab aktif dengan status Tersedia saat tanpa filter tanggal', async () => {
    labsRepo.find.mockResolvedValue([
      {
        id: 'lab-1',
        kode: 'LAB-KOM-01',
        nama: 'Lab Komputer 1',
        pengelola: 'FIKSI',
        isActive: true,
      },
    ]);

    const result = await service.findAll();

    expect(result).toEqual([
      {
        id: 'lab-1',
        kode: 'LAB-KOM-01',
        nama: 'Lab Komputer 1',
        pengelola: 'FIKSI',
        isActive: true,
        status: 'Tersedia',
      },
    ]);
  });

  it('menandai lab sebagai Sedang Digunakan pada tanggal yang terpakai', async () => {
    dataSource.query.mockResolvedValue([
      {
        id: 'lab-1',
        kode: 'LAB-KOM-01',
        nama: 'Lab Komputer 1',
        pengelola: 'FIKSI',
        isActive: 1,
        activeBookings: '0',
      },
      {
        id: 'lab-2',
        kode: 'LAB-KOM-02',
        nama: 'Lab Komputer 2',
        pengelola: 'FIKSI',
        isActive: 1,
        activeBookings: '1',
      },
    ]);

    const result = await service.findAll('2026-12-30');

    expect(result).toEqual([
      {
        id: 'lab-1',
        kode: 'LAB-KOM-01',
        nama: 'Lab Komputer 1',
        pengelola: 'FIKSI',
        isActive: true,
        status: 'Tersedia',
      },
      {
        id: 'lab-2',
        kode: 'LAB-KOM-02',
        nama: 'Lab Komputer 2',
        pengelola: 'FIKSI',
        isActive: true,
        status: 'Sedang Digunakan',
      },
    ]);
  });

  it('menolak format tanggal tidak valid pada findAvailability', async () => {
    await expect(service.findAvailability('30-12-2026')).rejects.toThrow(
      ConflictException,
    );
  });
});
