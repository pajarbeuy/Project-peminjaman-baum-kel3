import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoanRequestStatusHistory } from '../loan-requests/entities/loan-request-status-history.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LoanRequestStatusHistory,
      LoanRequest,
      User,
      Faculty,
    ]),
  ],
  controllers: [AuditController],
  providers: [AuditService],
})
export class AuditModule {}
