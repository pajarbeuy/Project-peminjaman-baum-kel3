import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import type { UploadedDocumentFile } from '../common/interfaces/uploaded-file.interface';
import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import { UpdateLoanRequestDto } from './dto/update-loan-request.dto';
import {
  BAUM_VISIBLE_STATUSES,
  ListBaumLoanRequestsQueryDto,
} from './dto/list-baum-loan-requests-query.dto';
import { LoanRequestsService } from './loan-requests.service';
import { RejectLoanRequestDto } from './dto/reject-loan-request.dto';
import { TuDecisionDto } from './dto/tu-decision.dto';
import { BaumDecisionDto } from './dto/baum-decision.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';
import { LoanDocumentType } from '../common/enums/loan-document-type.enum';
import { apiErrorExample } from '../common/swagger/api-error-responses';

const LOAN_REQUEST_EXAMPLE = {
  id: '550e8400-e29b-41d4-a716-446655440010',
  userId: '550e8400-e29b-41d4-a716-446655440020',
  tanggalMulai: '2026-12-30',
  durasiHari: 2,
  keperluan: 'Seminar Nasional Teknologi Informasi',
  unitKerja: 'HIMA Sistem Informasi',
  penanggungJawab: 'Budi Santoso',
  kontakPeminjam: '081234567890',
  roomId: '550e8400-e29b-41d4-a716-446655440002',
  labId: null,
  status: 'DRAFT',
  rejectionReason: null,
  createdAt: '2026-12-19T08:00:00.000Z',
};

const HYDRATED_REPORT_EXAMPLE = {
  ...LOAN_REQUEST_EXAMPLE,
  status: 'DIAJUKAN',
  peminjam: {
    id: '550e8400-e29b-41d4-a716-446655440020',
    namaLengkap: 'Mahasiswa SI',
    email: 'mahasiswa@ukri.ac.id',
    nim: '2024001001',
    fakultasId: 'a1000000-0000-4000-8000-000000000001',
    namaFakultas: 'Fakultas Fiksi',
    programId: '550e8400-e29b-41d4-a716-446655440030',
    namaProgram: 'Sistem Informasi',
    akunAktif: true,
  },
  ruang: {
    id: '550e8400-e29b-41d4-a716-446655440002',
    kode: '6.1',
    lantai: 6,
    nomor: 1,
  },
  laboratorium: null,
  kelengkapanBerkas: {
    suratBidang3: true,
    biodata: true,
    ktm: true,
  },
  dokumen: [
    {
      id: '550e8400-e29b-41d4-a716-446655440040',
      jenis: 'SURAT_BIDANG_3',
      namaAsli: 'surat-izin.pdf',
      mimeType: 'application/pdf',
      ukuran: 102400,
      createdAt: '2026-12-19T08:01:00.000Z',
    },
  ],
  barang: [
    {
      itemId: '550e8400-e29b-41d4-a716-446655440001',
      nama: 'Proyektor',
      kode: 'BRG-PRO-001',
      kategori: 'Elektronik',
      jumlah: 2,
    },
  ],
};

@ApiTags('Loan Requests')
@ApiBearerAuth('access-token')
@Controller('loan-requests')
export class LoanRequestsController {
  constructor(private readonly service: LoanRequestsService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @ApiOperation({ summary: 'Membuat draft pengajuan peminjaman (khusus MAHASISWA)' })
  @ApiResponse({
    status: 201,
    description: 'Draft pengajuan berhasil dibuat.',
    schema: { example: LOAN_REQUEST_EXAMPLE },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Tanggal peminjaman harus minimal H-7.', 'Validasi H-7, sarana, atau barang gagal.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya role MAHASISWA yang dapat membuat pengajuan.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Ruang tidak ditemukan.', 'Ruang, laboratorium, atau barang tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Ruang atau laboratorium tidak tersedia pada tanggal tersebut.', 'Jadwal bentrok atau stok barang tidak mencukupi.'))
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateLoanRequestDto) {
    return this.service.create(user.sub, dto, user.role);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Daftar pengajuan milik pengguna yang sedang login' })
  @ApiQuery({ name: 'page', required: false, example: 1, description: 'Nomor halaman opsional (>= 1)' })
  @ApiQuery({ name: 'limit', required: false, example: 20, description: 'Jumlah item per halaman opsional (1-100)' })
  @ApiResponse({
    status: 200,
    description: 'Daftar pengajuan milik pengguna.',
    schema: { example: [LOAN_REQUEST_EXAMPLE] },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  findMine(
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findMine(
      user.sub,
      page !== undefined ? Number(page) : undefined,
      limit !== undefined ? Number(limit) : undefined,
    );
  }

  @Get('tu/faculty')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({ summary: 'Daftar pengajuan mahasiswa dari fakultas asal TU (BR-03)' })
  @ApiQuery({ name: 'page', required: false, example: 1, description: 'Nomor halaman opsional (>= 1)' })
  @ApiQuery({ name: 'limit', required: false, example: 20, description: 'Jumlah item per halaman opsional (1-100)' })
  @ApiResponse({
    status: 200,
    description: 'Daftar pengajuan non-draft dalam fakultas TU.',
    schema: { example: [HYDRATED_REPORT_EXAMPLE] },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Akun TU tidak memiliki cakupan fakultas yang valid.', 'Bukan role TU atau akun TU tidak memiliki fakultas terdaftar.'))
  findTuFacultyRequests(
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findTuFacultyRequests(
      user.sub,
      page !== undefined ? Number(page) : undefined,
      limit !== undefined ? Number(limit) : undefined,
    );
  }

  @Get('tu/faculty/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Detail laporan lengkap pengajuan mahasiswa dalam fakultas TU',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 200,
    description: 'Detail laporan pengajuan beserta riwayat status.',
    schema: { example: { ...HYDRATED_REPORT_EXAMPLE, riwayatStatus: [] } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Bukan role TU, masih DRAFT, atau pengajuan lintas fakultas.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  findTuFacultyRequestById(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
  ) {
    return this.service.findTuFacultyRequestById(id, user.sub);
  }

  @Get('baum')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary: 'Daftar pengajuan yang telah diverifikasi TU untuk BAUM/Kabag/Kabiro',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: BAUM_VISIBLE_STATUSES,
  })
  @ApiQuery({ name: 'page', required: false, example: 1, description: 'Nomor halaman opsional (>= 1)' })
  @ApiQuery({ name: 'limit', required: false, example: 20, description: 'Jumlah item per halaman opsional (1-100)' })
  @ApiResponse({
    status: 200,
    description: 'Daftar pengajuan pasca-verifikasi TU.',
    schema: { example: [{ ...HYDRATED_REPORT_EXAMPLE, status: 'DIVERIFIKASI_TU' }] },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Filter status tidak valid untuk antrean BAUM.', 'Query status tidak valid.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk BAUM_STAFF, KABAG_UMUM, atau KABIRO.'))
  findBaumRequests(
    @Query() query: ListBaumLoanRequestsQueryDto,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findBaumRequests(
      query.status,
      page !== undefined ? Number(page) : undefined,
      limit !== undefined ? Number(limit) : undefined,
    );
  }

  @Get('baum/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary: 'Detail laporan lengkap pengajuan yang telah diverifikasi TU',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 200,
    description: 'Detail laporan pengajuan beserta riwayat status dan notifikasi Kabiro.',
    schema: { example: { ...HYDRATED_REPORT_EXAMPLE, status: 'DIVERIFIKASI_TU', riwayatStatus: [], notifikasiKabiro: [] } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Pengajuan belum diverifikasi oleh TU.', 'Role tidak berwenang atau pengajuan belum melewati verifikasi TU.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  findBaumRequestById(@Param('id') id: string) {
    return this.service.findBaumRequestById(id);
  }

  @Get('baum/:id/status-history')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary: 'Riwayat perubahan status pengajuan yang telah diverifikasi TU',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({ status: 200, description: 'Riwayat status pengajuan.' })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Pengajuan belum diverifikasi oleh TU.', 'Role tidak berwenang atau pengajuan belum diverifikasi TU.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  statusHistoryForBaum(@Param('id') id: string) {
    return this.service.statusHistoryForBaum(id);
  }

  @Get('baum/:id/documents/:documentId')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary:
      'Mengunduh dokumen pengajuan secara privat untuk pemeriksaan BAUM/Kabag/Kabiro',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiParam({ name: 'documentId', description: 'UUID dokumen' })
  @ApiResponse({ status: 200, description: 'Stream file dokumen privat.' })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Pengajuan belum diverifikasi oleh TU.', 'Role tidak berwenang atau pengajuan belum diverifikasi TU.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Dokumen tidak ditemukan.', 'Pengajuan atau dokumen tidak ditemukan.'))
  async downloadBaumDocument(
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    const file = await this.service.documentForBaum(id, documentId);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @ApiOperation({
    summary:
      'Mengubah pengajuan peminjaman hanya selama berstatus DIAJUKAN (FR-17, FR-18)',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 200,
    description: 'Perubahan pengajuan tersimpan dan tercatat di riwayat.',
    schema: {
      example: {
        ...LOAN_REQUEST_EXAMPLE,
        status: 'DIAJUKAN',
        barang: [{ itemId: '550e8400-e29b-41d4-a716-446655440001', jumlah: 2 }],
      },
    },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Minimal satu perubahan data pengajuan harus dikirim.', 'Payload tidak valid, H-7 tidak terpenuhi, atau barang duplikat.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki izin untuk mengubah pengajuan milik pengguna lain.', 'Bukan role MAHASISWA atau bukan pemilik pengajuan.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan, ruang, laboratorium, atau barang tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Pengajuan yang sudah diverifikasi TU tidak dapat diubah; silakan buat pengajuan baru.', 'Status bukan DIAJUKAN, jadwal bentrok, atau stok tidak mencukupi.'))
  update(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: UpdateLoanRequestDto,
  ) {
    return this.service.update(user.sub, user.role, id, dto);
  }

  @Post(':id/submit')
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @ApiOperation({ summary: 'Mengirim draft setelah dokumen wajib lengkap (DRAFT -> DIAJUKAN)' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Pengajuan berhasil dikirim (status DIAJUKAN).',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DIAJUKAN' } },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Dokumen wajib belum lengkap.', 'Dokumen wajib atau data identitas/fakultas mahasiswa belum lengkap.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Bukan role MAHASISWA.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Pengajuan sudah dikirim atau tidak dapat dikirim ulang.', 'Status bukan DRAFT.'))
  submit(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.submit(user.sub, id, user.role);
  }

  @Post(':id/tu-decision')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Memutuskan verifikasi tahap pertama oleh TU (SETUJU atau TOLAK)',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description:
      'Keputusan TU berhasil dicatat (DIVERIFIKASI_TU atau DITOLAK).',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DIVERIFIKASI_TU' } },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Alasan penolakan wajib diisi.', 'Payload tidak valid, alasan kosong, atau data/berkas belum lengkap.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Role bukan TU atau pengajuan lintas fakultas (BR-03).'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'TU hanya dapat memeriksa pengajuan yang menunggu verifikasi.', 'Status pengajuan bukan DIAJUKAN.'))
  tuDecision(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: TuDecisionDto,
  ) {
    return this.service.decideByTu(id, user.sub, user.role, dto);
  }

  @Post(':id/verify-tu')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary:
      'Menyetujui verifikasi tahap pertama dan meneruskan pengajuan ke BAUM',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Verifikasi TU berhasil (DIVERIFIKASI_TU).',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DIVERIFIKASI_TU' } },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Berkas wajib belum lengkap untuk verifikasi TU.', 'Data mahasiswa atau dokumen wajib belum lengkap.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Role bukan TU atau pengajuan lintas fakultas.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'TU hanya dapat memeriksa pengajuan yang menunggu verifikasi.', 'Status bukan DIAJUKAN.'))
  verifyTu(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'verify');
  }

  @Post(':id/process-baum')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiOperation({ summary: 'Memulai pemrosesan pengajuan oleh staf BAUM (DIVERIFIKASI_TU -> DIPROSES_BAUM)' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Status berubah menjadi DIPROSES_BAUM.',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DIPROSES_BAUM' } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk role BAUM_STAFF.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Transisi status atau role tidak valid.', 'Status bukan DIVERIFIKASI_TU.'))
  processBaum(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'process');
  }

  @Post(':id/baum-decision')
  @UseGuards(RolesGuard)
  @Roles(Role.KABAG_UMUM)
  @ApiOperation({
    summary:
      'Keputusan akhir peminjaman oleh Kabag Umum (SETUJU atau TOLAK) dengan notifikasi diketahui ke Kabiro Umum (BR-04)',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description:
      'Keputusan akhir tersimpan (DISETUJUI atau DITOLAK) dan notifikasi dikirim ke Kabiro Umum.',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DISETUJUI' } },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Alasan penolakan wajib diisi.', 'Payload tidak valid atau alasan penolakan kosong.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Hanya Kabag Umum yang berwenang mengambil keputusan akhir (BR-04).', 'Role bukan KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan, ruang, atau laboratorium tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Keputusan akhir hanya dapat diberikan pada pengajuan berstatus DIPROSES_BAUM.', 'Status bukan DIPROSES_BAUM, jadwal bentrok, atau stok barang tidak mencukupi.'))
  baumDecision(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: BaumDecisionDto,
  ) {
    return this.service.decideByBaum(id, user.sub, user.role, dto);
  }

  @Post(':id/approve')
  @UseGuards(RolesGuard)
  @Roles(Role.KABAG_UMUM)
  @ApiOperation({
    summary:
      'Menyetujui pengajuan peminjaman (DIPROSES_BAUM -> DISETUJUI, khusus Kabag Umum dengan validasi ketersediaan)',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Pengajuan disetujui (DISETUJUI).',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DISETUJUI' } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk KABAG_UMUM.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Transisi status atau role tidak valid.', 'Status bukan DIPROSES_BAUM, jadwal bentrok, atau stok barang tidak mencukupi.'))
  approve(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'approve');
  }

  @Post(':id/reject')
  @UseGuards(RolesGuard)
  @Roles(Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({ summary: 'Menolak pengajuan peminjaman dengan alasan wajib' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Pengajuan ditolak (DITOLAK).',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DITOLAK', rejectionReason: 'Dokumen belum sesuai.' } },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Alasan penolakan wajib diisi.', 'Alasan penolakan kosong atau melebihi batas.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Role tidak berwenang atau TU lintas fakultas.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Transisi status atau role tidak valid.', 'Status tidak sesuai untuk penolakan oleh role terkait.'))
  reject(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() dto: RejectLoanRequestDto,
  ) {
    return this.service.transition(
      id,
      user.sub,
      user.role,
      'reject',
      dto.alasan,
    );
  }

  @Get(':id/surat-pdf')
  @UseGuards(RolesGuard)
  @Roles(
    Role.MAHASISWA,
    Role.TU,
    Role.BAUM_STAFF,
    Role.KABAG_UMUM,
    Role.KABIRO,
  )
  @ApiOperation({
    summary:
      'Mengunduh surat persetujuan peminjaman PDF setelah pengajuan disetujui (BR-10, FR-29a)',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 200,
    description: 'File PDF surat persetujuan peminjaman.',
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki izin untuk mengunduh surat pengajuan pengguna lain.', 'Bukan pemilik, TU lintas fakultas, atau role tidak berwenang.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Surat persetujuan PDF hanya tersedia setelah pengajuan disetujui.', 'Status pengajuan belum DISETUJUI.'))
  async downloadApprovalLetterPdf(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
  ) {
    const file = await this.service.getApprovalLetterPdf(
      id,
      user.sub,
      user.role,
    );
    return new StreamableFile(file.buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.filename}"`,
    });
  }

  @Get(':id/status-history')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Riwayat perubahan status pengajuan dalam cakupan fakultas TU',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({ status: 200, description: 'Daftar riwayat perubahan status.' })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Bukan role TU atau pengajuan lintas fakultas.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan.'))
  statusHistory(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.statusHistoryForTu(id, user.sub);
  }

  @Get(':id/documents/:documentId')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Mengunduh dokumen pengajuan secara privat untuk pemeriksaan TU',
  })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiParam({ name: 'documentId', description: 'UUID dokumen' })
  @ApiResponse({ status: 200, description: 'Stream file dokumen privat.' })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'TU tidak dapat mengakses pengajuan dari fakultas lain.', 'Bukan role TU atau pengajuan lintas fakultas.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Dokumen tidak ditemukan.', 'Pengajuan atau dokumen tidak ditemukan.'))
  async downloadTuDocument(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    const file = await this.service.documentForTu(id, documentId, user.sub);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }

  @Post(':id/handover')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiOperation({ summary: 'Mencatat serah-terima/pengeluaran barang (DISETUJUI -> DIKELUARKAN)' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Serah-terima tercatat (DIKELUARKAN) dan stok keluar diperbarui.',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'DIKELUARKAN' } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk role BAUM_STAFF.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Barang tidak ditemukan.', 'Barang pada pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Status pengajuan tidak sesuai untuk operasi stok.', 'Status bukan DISETUJUI, stok tidak cukup, atau pergerakan stok duplikat.'))
  handover(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.handover(id, user.sub);
  }

  @Post(':id/return')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiOperation({ summary: 'Mencatat pengembalian barang (DIKELUARKAN -> SELESAI)' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiResponse({
    status: 201,
    description: 'Pengembalian tercatat (SELESAI) dan stok kembali diperbarui.',
    schema: { example: { ...LOAN_REQUEST_EXAMPLE, status: 'SELESAI' } },
  })
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Anda tidak memiliki akses untuk melakukan tindakan ini.', 'Hanya untuk role BAUM_STAFF.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Barang tidak ditemukan.', 'Barang pada pengajuan tidak ditemukan.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Status pengajuan tidak sesuai untuk operasi stok.', 'Status bukan DIKELUARKAN atau pergerakan stok duplikat.'))
  returnItems(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.returnItems(id, user.sub);
  }

  @Post(':id/documents')
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: Number(process.env.UPLOAD_MAX_BYTES ?? 10 * 1024 * 1024),
      },
    }),
  )
  @ApiOperation({ summary: 'Upload dokumen pendukung pengajuan secara privat (khusus MAHASISWA)' })
  @ApiParam({ name: 'id', description: 'UUID pengajuan peminjaman' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['jenis', 'file'],
      properties: {
        jenis: {
          type: 'string',
          enum: Object.values(LoanDocumentType),
          example: LoanDocumentType.SURAT_BIDANG_3,
        },
        file: {
          type: 'string',
          format: 'binary',
          description: 'File PDF, JPG, atau PNG (maksimal sesuai UPLOAD_MAX_BYTES, default 10 MB).',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Dokumen berhasil diunggah secara privat.',
    schema: {
      example: {
        id: '550e8400-e29b-41d4-a716-446655440040',
        loanRequestId: '550e8400-e29b-41d4-a716-446655440010',
        jenis: 'SURAT_BIDANG_3',
        namaAsli: 'surat-izin.pdf',
        mimeType: 'application/pdf',
        ukuran: 102400,
        createdAt: '2026-12-19T08:01:00.000Z',
      },
    },
  })
  @ApiResponse(apiErrorExample(400, 'Bad Request', 'Format dokumen tidak didukung.', 'File kosong, jenis invalid, format tidak didukung, atau ukuran melebihi batas.'))
  @ApiResponse(apiErrorExample(401, 'Unauthorized', 'Unauthorized', 'Belum terautentikasi.'))
  @ApiResponse(apiErrorExample(403, 'Forbidden', 'Hanya mahasiswa yang dapat mengunggah dokumen pengajuan.', 'Role bukan MAHASISWA.'))
  @ApiResponse(apiErrorExample(404, 'Not Found', 'Pengajuan tidak ditemukan.', 'Pengajuan tidak ditemukan atau bukan milik pengguna.'))
  @ApiResponse(apiErrorExample(409, 'Conflict', 'Pengajuan yang sudah diverifikasi TU tidak dapat diubah; silakan buat pengajuan baru.', 'Status pengajuan sudah melewati tahap verifikasi TU.'))
  uploadDocument(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body('jenis') jenis: string,
    @UploadedFile() file: UploadedDocumentFile,
  ) {
    if (!file) throw new BadRequestException('File wajib diunggah.');
    return this.service.addDocument(user.sub, user.role, id, jenis, file);
  }
}
