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

  it('memverifikasi skenario U-1 s.d. U-9 rumus K-01 Opsi A pada findAvailability', async () => {
    const scenarios = [
      // U-1: DIAJUKAN mencakup d -> masuk reservasi
      { code: 'U-1', status: 'DIAJUKAN', jumlahDipinjam: 0, jumlahTerpakai: 4, expected: 6 },
      // U-2: DIVERIFIKASI_TU dan DIPROSES_BAUM mencakup d -> masuk reservasi
      { code: 'U-2a', status: 'DIVERIFIKASI_TU', jumlahDipinjam: 0, jumlahTerpakai: 3, expected: 7 },
      { code: 'U-2b', status: 'DIPROSES_BAUM', jumlahDipinjam: 0, jumlahTerpakai: 5, expected: 5 },
      // U-3: DISETUJUI mencakup d -> masuk reservasi (stok fisik belum berubah)
      { code: 'U-3', status: 'DISETUJUI', jumlahDipinjam: 0, jumlahTerpakai: 4, expected: 6 },
      // U-4: DIKELUARKAN -> masuk jumlahDipinjam, tidak masuk reservasi (tidak double-count)
      { code: 'U-4', status: 'DIKELUARKAN', jumlahDipinjam: 4, jumlahTerpakai: 0, expected: 6 },
      // U-5: SELESAI -> tidak dihitung di kedua komponen
      { code: 'U-5', status: 'SELESAI', jumlahDipinjam: 0, jumlahTerpakai: 0, expected: 10 },
      // U-6: DITOLAK -> tidak dihitung di kedua komponen
      { code: 'U-6', status: 'DITOLAK', jumlahDipinjam: 0, jumlahTerpakai: 0, expected: 10 },
      // U-7: Tanggal d di luar rentang pengajuan -> jumlahTerpakai = 0
      { code: 'U-7', status: 'OUT_OF_RANGE', jumlahDipinjam: 2, jumlahTerpakai: 0, expected: 8 },
      // U-8: Reservasi + dipinjam melebihi totalStok -> dibatasi 0 (tidak negatif)
      { code: 'U-8', status: 'CLAMP_ZERO', jumlahDipinjam: 6, jumlahTerpakai: 7, expected: 0 },
    ];

    for (const s of scenarios) {
      dataSource.query.mockResolvedValueOnce([
        {
          id: `item-${s.code}`,
          kode: `BRG-${s.code}`,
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

    // U-9: Format tanggal salah -> HTTP 400 BadRequestException
    await expect(service.findAvailability('2026/12/30')).rejects.toThrow(
      BadRequestException,
    );
  });
});
