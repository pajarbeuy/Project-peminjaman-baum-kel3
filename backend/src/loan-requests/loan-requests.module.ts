import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Item } from '../items/entities/item.entity';
import { Lab } from '../labs/entities/lab.entity';
import { Room } from '../rooms/entities/room.entity';
import { LoanRequestItem } from './entities/loan-request-item.entity';
import { LoanRequest } from './entities/loan-request.entity';
import { LoanDocument } from './entities/loan-document.entity';
import { LoanRequestStatusHistory } from './entities/loan-request-status-history.entity';
import { StockMovement } from '../stock/entities/stock-movement.entity';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { Program } from '../programs/entities/program.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { LoanRequestsController } from './loan-requests.controller';
import { LoanRequestsService } from './loan-requests.service';
import { ApprovalLetterPdfService } from './approval-letter-pdf.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LoanRequest,
      LoanRequestItem,
      LoanDocument,
      LoanRequestStatusHistory,
      StockMovement,
      Item,
      Room,
      Lab,
      User,
      Faculty,
      Program,
    ]),
    NotificationsModule,
  ],
  controllers: [LoanRequestsController],
  providers: [LoanRequestsService, ApprovalLetterPdfService],
})
export class LoanRequestsModule {}
