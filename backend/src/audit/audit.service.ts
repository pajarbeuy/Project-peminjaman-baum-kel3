import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { LoanRequestStatusHistory } from '../loan-requests/entities/loan-request-status-history.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';

const ALLOWED_AUDIT_ROLES: Role[] = [
  Role.TU,
  Role.BAUM_STAFF,
  Role.KABAG_UMUM,
  Role.KABIRO,
];

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(LoanRequestStatusHistory)
    private readonly histories: Repository<LoanRequestStatusHistory>,
    @InjectRepository(LoanRequest)
    private readonly requests: Repository<LoanRequest>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(Faculty)
    private readonly faculties: Repository<Faculty>,
  ) {}

  async findAll(
    actorId: string,
    role: Role,
    query: ListAuditLogsQueryDto,
  ) {
    if (!ALLOWED_AUDIT_ROLES.includes(role)) {
      throw new ForbiddenException(
        'Hanya staf berwenang yang dapat mengakses audit log.',
      );
    }

    if (query.dateFrom) {
      this.assertValidDate('dateFrom', query.dateFrom);
    }
    if (query.dateTo) {
      this.assertValidDate('dateTo', query.dateTo);
    }
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) {
      throw new BadRequestException(
        'dateFrom tidak boleh lebih besar dari dateTo.',
      );
    }

    const qb = this.histories.createQueryBuilder('history');

    if (role === Role.TU) {
      const facultyId = await this.getTuFaculty(actorId);
      qb.innerJoin(
        LoanRequest,
        'request',
        'request.id = history.loanRequestId',
      )
        .innerJoin(User, 'student', 'student.id = request.userId')
        .where('student.fakultasId = :facultyId', { facultyId })
        .andWhere('student.role = :studentRole', {
          studentRole: Role.MAHASISWA,
        })
        .andWhere('history.toStatus != :draftStatus', {
          draftStatus: LoanRequestStatus.DRAFT,
        });
    }

    if (query.status) {
      qb.andWhere('history.toStatus = :status', { status: query.status });
    }
    if (query.actorId) {
      qb.andWhere('history.actorId = :actorId', { actorId: query.actorId });
    }
    if (query.actorRole) {
      qb.andWhere('history.actorRole = :actorRole', {
        actorRole: query.actorRole,
      });
    }
    if (query.loanRequestId) {
      qb.andWhere('history.loanRequestId = :loanRequestId', {
        loanRequestId: query.loanRequestId,
      });
    }
    if (query.dateFrom) {
      qb.andWhere('history.createdAt >= :dateFrom', {
        dateFrom: `${query.dateFrom} 00:00:00`,
      });
    }
    if (query.dateTo) {
      qb.andWhere('history.createdAt <= :dateTo', {
        dateTo: `${query.dateTo} 23:59:59`,
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, total] = await qb
      .orderBy('history.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    if (!rows.length) {
      return {
        items: [],
        meta: {
          page,
          limit,
          total,
          totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        },
      };
    }

    const actorIds = [...new Set(rows.map((row) => row.actorId))];
    const requestIds = [...new Set(rows.map((row) => row.loanRequestId))];

    const [actors, requests] = await Promise.all([
      this.users.find({
        where: { id: In(actorIds) },
        select: { id: true, namaLengkap: true },
      }),
      this.requests.find({
        where: { id: In(requestIds) },
        select: {
          id: true,
          status: true,
          tanggalMulai: true,
          durasiHari: true,
          unitKerja: true,
        },
      }),
    ]);

    const actorNames = new Map(
      actors.map((actor) => [actor.id, actor.namaLengkap]),
    );
    const requestsById = new Map(requests.map((req) => [req.id, req]));

    const items = rows.map((row) => {
      const loanRequest = requestsById.get(row.loanRequestId);
      return {
        id: row.id,
        loanRequestId: row.loanRequestId,
        fromStatus: row.fromStatus,
        toStatus: row.toStatus,
        actorId: row.actorId,
        actorName: actorNames.get(row.actorId) ?? null,
        actorRole: row.actorRole,
        reason: row.reason,
        createdAt: row.createdAt,
        pengajuan: loanRequest
          ? {
              id: loanRequest.id,
              status: loanRequest.status,
              tanggalMulai: loanRequest.tanggalMulai,
              durasiHari: loanRequest.durasiHari,
              unitKerja: loanRequest.unitKerja,
            }
          : null,
      };
    });

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private assertValidDate(label: string, value: string): void {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) {
      throw new BadRequestException(`Format ${label} harus YYYY-MM-DD.`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      throw new BadRequestException(`${label} bukan tanggal kalender yang valid.`);
    }
  }

  private async getTuFaculty(actorId: string): Promise<string> {
    const actor = await this.users.findOne({
      where: { id: actorId },
      select: { id: true, role: true, fakultasId: true, isActive: true },
    });
    if (!actor || !actor.isActive || actor.role !== Role.TU || !actor.fakultasId) {
      throw new ForbiddenException(
        'Akun TU tidak memiliki cakupan fakultas yang valid.',
      );
    }
    const faculty = await this.faculties.findOne({
      where: { id: actor.fakultasId },
      select: { id: true },
    });
    if (!faculty) {
      throw new ForbiddenException('Fakultas pada akun TU tidak terdaftar.');
    }
    return actor.fakultasId;
  }
}
