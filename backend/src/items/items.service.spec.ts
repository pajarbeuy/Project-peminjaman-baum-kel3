import { BadRequestException } from '@nestjs/common';
import { ItemsService } from './items.service';

describe('ItemsService (CR-02 stok availability)', () => {
  let service: ItemsService;
  let itemsRepo: { find: jest.Mock; findOne: jest.Mock };
  let movementsRepo: { find: jest.Mock };
  let dataSource: { query: jest.Mock };

  beforeEach(() => {
    itemsRepo = { find: jest.fn(), findOne: jest.fn() };
    movementsRepo = { find: jest.fn() };
    dataSource = { query: jest.fn() };
    service = new ItemsService(
      itemsRepo as never,
      movementsRepo as never,
      dataSource as never,
    );
  });

  it('menolak format tanggal tidak valid dengan BadRequestException (400)', async () => {
    await expect(service.findAvailability('23-12-2026')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('tidak menghitung ulang status DIKELUARKAN pada jumlahTerpakai dan menjaga stokTersedia tidak negatif', async () => {
    dataSource.query.mockResolvedValue([
      {
        id: 'item-1',
        kode: 'BRG-01',
        nama: 'Kursi Kuliah',
        kategori: 'Furnitur',
        totalStok: 100,
        jumlahDipinjam: 20, // sudah keluar (DIKELUARKAN)
        isActive: true,
        jumlahTerpakai: '15', // reservasi sebelum serah-terima
      },
      {
        id: 'item-2',
        kode: 'BRG-02',
        nama: 'Proyektor',
        kategori: 'Elektronik',
        totalStok: 5,
        jumlahDipinjam: 4,
        isActive: true,
        jumlahTerpakai: '3',
      },
    ]);

    const result = await service.findAvailability('2026-12-30');

    const sql = dataSource.query.mock.calls[0][0] as string;
    expect(sql).toContain(
      "lr.status IN ('DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI')",
    );
    expect(sql).not.toContain("'DIKELUARKAN'");
    expect(sql).not.toContain("'SELESAI'");
    expect(sql).not.toContain("'DITOLAK'");

    expect(result[0]).toMatchObject({
      id: 'item-1',
      jumlahDipinjam: 20,
      jumlahTerpakai: 15,
      stokTersedia: 65,
    });
    expect(result[1]).toMatchObject({
      id: 'item-2',
      stokTersedia: 0,
    });
  });

  it('memverifikasi perhitungan K-01: DIAJUKAN/DISETUJUI mengurangi via jumlahTerpakai, DIKELUARKAN hanya via jumlahDipinjam, SELESAI/DITOLAK tidak mengurangi', async () => {
    const scenarios = [
      { status: 'DIAJUKAN', jumlahDipinjam: 0, jumlahTerpakai: 4, expected: 6 },
      { status: 'DISETUJUI', jumlahDipinjam: 0, jumlahTerpakai: 4, expected: 6 },
      { status: 'DIKELUARKAN', jumlahDipinjam: 4, jumlahTerpakai: 0, expected: 6 },
      { status: 'SELESAI', jumlahDipinjam: 0, jumlahTerpakai: 0, expected: 10 },
      { status: 'DITOLAK', jumlahDipinjam: 0, jumlahTerpakai: 0, expected: 10 },
    ];

    for (const s of scenarios) {
      dataSource.query.mockResolvedValueOnce([
        {
          id: `item-${s.status}`,
          kode: 'BRG-TEST',
          nama: 'Barang Uji',
          kategori: 'Uji',
          totalStok: 10,
          jumlahDipinjam: s.jumlahDipinjam,
          isActive: true,
          jumlahTerpakai: String(s.jumlahTerpakai),
        },
      ]);

      const [row] = await service.findAvailability('2026-12-30');
      expect(row.stokTersedia).toBe(s.expected);
    }
  });
});
