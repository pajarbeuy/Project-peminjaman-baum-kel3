import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import type { UploadedDocumentFile } from '../common/interfaces/uploaded-file.interface';
import { CreateLoanRequestDto } from './dto/create-loan-request.dto';
import {
  BAUM_VISIBLE_STATUSES,
  ListBaumLoanRequestsQueryDto,
} from './dto/list-baum-loan-requests-query.dto';
import { LoanRequestsService } from './loan-requests.service';
import { RejectLoanRequestDto } from './dto/reject-loan-request.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Role } from '../common/enums/role.enum';

@ApiTags('Loan Requests')
@ApiBearerAuth('access-token')
@Controller('loan-requests')
export class LoanRequestsController {
  constructor(private readonly service: LoanRequestsService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @ApiOperation({ summary: 'Membuat pengajuan peminjaman' })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateLoanRequestDto) {
    return this.service.create(user.sub, dto, user.role);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Daftar pengajuan milik pengguna' })
  findMine(@CurrentUser() user: JwtPayload) {
    return this.service.findMine(user.sub);
  }

  @Get('tu/faculty')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({ summary: 'Daftar pengajuan mahasiswa dari fakultas TU' })
  findTuFacultyRequests(@CurrentUser() user: JwtPayload) {
    return this.service.findTuFacultyRequests(user.sub);
  }

  @Get('tu/faculty/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Detail laporan lengkap pengajuan mahasiswa dalam fakultas TU',
  })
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
    summary: 'Daftar pengajuan yang telah diverifikasi TU untuk BAUM',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: BAUM_VISIBLE_STATUSES,
  })
  findBaumRequests(@Query() query: ListBaumLoanRequestsQueryDto) {
    return this.service.findBaumRequests(query.status);
  }

  @Get('baum/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary: 'Detail laporan lengkap pengajuan yang telah diverifikasi TU',
  })
  findBaumRequestById(@Param('id') id: string) {
    return this.service.findBaumRequestById(id);
  }

  @Get('baum/:id/status-history')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF, Role.KABAG_UMUM, Role.KABIRO)
  @ApiOperation({
    summary: 'Riwayat perubahan status pengajuan yang telah diverifikasi TU',
  })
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

  @Post(':id/submit')
  @UseGuards(RolesGuard)
  @Roles(Role.MAHASISWA)
  @ApiOperation({ summary: 'Mengirim draft setelah dokumen wajib lengkap' })
  submit(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.submit(user.sub, id, user.role);
  }

  @Post(':id/verify-tu')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary:
      'Menyetujui verifikasi tahap pertama dan meneruskan pengajuan ke BAUM',
  })
  verifyTu(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'verify');
  }

  @Post(':id/process-baum')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiOperation({ summary: 'Memulai pemrosesan pengajuan oleh staf BAUM' })
  processBaum(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'process');
  }

  @Post(':id/approve')
  @UseGuards(RolesGuard)
  @Roles(Role.KABAG_UMUM)
  @ApiOperation({
    summary: 'Menyetujui pengajuan peminjaman (keputusan akhir khusus Kabag Umum)',
  })
  approve(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.transition(id, user.sub, user.role, 'approve');
  }

  @Post(':id/reject')
  @UseGuards(RolesGuard)
  @Roles(Role.TU, Role.BAUM_STAFF, Role.KABAG_UMUM)
  @ApiOperation({ summary: 'Menolak pengajuan peminjaman dengan alasan' })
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

  @Get(':id/status-history')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Riwayat perubahan status pengajuan dalam cakupan fakultas TU',
  })
  statusHistory(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.statusHistoryForTu(id, user.sub);
  }

  @Get(':id/documents/:documentId')
  @UseGuards(RolesGuard)
  @Roles(Role.TU)
  @ApiOperation({
    summary: 'Mengunduh dokumen pengajuan secara privat untuk pemeriksaan TU',
  })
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
  @ApiOperation({ summary: 'Mencatat serah-terima/pengeluaran barang' })
  handover(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.service.handover(id, user.sub);
  }

  @Post(':id/return')
  @UseGuards(RolesGuard)
  @Roles(Role.BAUM_STAFF)
  @ApiOperation({ summary: 'Mencatat pengembalian barang' })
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
  @ApiOperation({ summary: 'Upload dokumen pendukung pengajuan secara privat' })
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
