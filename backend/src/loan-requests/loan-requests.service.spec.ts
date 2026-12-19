import { BadRequestException, ConflictException } from '@nestjs/common';
import { LoanRequestsService } from './loan-requests.service';
import { LoanRequestStatus } from '../common/enums/loan-request-status.enum';
import { Role } from '../common/enums/role.enum';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanRequestStatusHistory } from './entities/loan-request-status-history.entity';
import { User } from '../users/entities/user.entity';

describe('LoanRequestsService approval authority', () => {
  let service: LoanRequestsService;
  let requests: { manager: { transaction: jest.Mock } };
  let requestRepository: { createQueryBuilder: jest.Mock; save: jest.Mock };
  let historyRepository: { create: jest.Mock; save: jest.Mock };
  let userRepository: Record<string, never>;
  let manager: { getRepository: jest.Mock };

  beforeEach(() => {
    requestRepository = {
      createQueryBuilder: jest.fn(() => {
        const query: {
          where: jest.Mock;
          setLock: jest.Mock;
          getOne: jest.Mock;
        } = {
          where: jest.fn(),
          setLock: jest.fn(),
          getOne: jest.fn(),
        };
        query.where.mockReturnValue(query);
        query.setLock.mockReturnValue(query);
        return query;
      }),
      save: jest.fn(async (request) => request),
    };
    historyRepository = {
      create: jest.fn((history) => history),
      save: jest.fn(async (history) => history),
    };
    userRepository = {};
    manager = {
      getRepository: jest.fn((entity) => {
        if (entity === LoanRequest) return requestRepository;
        if (entity === LoanRequestStatusHistory) return historyRepository;
        if (entity === User) return userRepository;
        throw new Error(`Unexpected repository: ${entity.name}`);
      }),
    };
    requests = {
      manager: {
        transaction: jest.fn(async (callback) => callback(manager)),
      },
    };
    service = new LoanRequestsService(
      requests as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  function mockRequest(request: object) {
    requestRepository.createQueryBuilder.mockImplementation(() => ({
      where: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(request),
    }));
  }

  it.each([Role.BAUM_STAFF, Role.KABAG_UMUM])(
    'allows %s to approve a processed request',
    async (role) => {
      const request = {
        id: 'request-id',
        status: LoanRequestStatus.DIPROSES_BAUM,
        rejectionReason: null,
      };
      mockRequest(request);

      const result = await service.transition(
        request.id,
        'actor-id',
        role,
        'approve',
      );

      expect(result.status).toBe(LoanRequestStatus.DISETUJUI);
      expect(requestRepository.save).toHaveBeenCalledWith(request);
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          fromStatus: LoanRequestStatus.DIPROSES_BAUM,
          toStatus: LoanRequestStatus.DISETUJUI,
          actorRole: role,
        }),
      );
    },
  );

  it.each([Role.BAUM_STAFF, Role.KABAG_UMUM])(
    'allows %s to reject with a reason',
    async (role) => {
      const request = {
        id: 'request-id',
        status: LoanRequestStatus.DIPROSES_BAUM,
        rejectionReason: null,
      };
      mockRequest(request);

      const result = await service.transition(
        request.id,
        'actor-id',
        role,
        'reject',
        ' Dokumen belum sesuai. ',
      );

      expect(result.status).toBe(LoanRequestStatus.DITOLAK);
      expect(result.rejectionReason).toBe('Dokumen belum sesuai.');
      expect(historyRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: 'Dokumen belum sesuai.',
        }),
      );
    },
  );

  it('does not allow a non-approver to approve', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    };
    mockRequest(request);

    await expect(
      service.transition(request.id, 'actor-id', Role.TU, 'approve'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('requires a reason when BAUM rejects', async () => {
    const request = {
      id: 'request-id',
      status: LoanRequestStatus.DIPROSES_BAUM,
      rejectionReason: null,
    };
    mockRequest(request);

    await expect(
      service.transition(request.id, 'actor-id', Role.BAUM_STAFF, 'reject'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
