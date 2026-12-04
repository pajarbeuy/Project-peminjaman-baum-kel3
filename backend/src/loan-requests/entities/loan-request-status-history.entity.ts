import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { LoanRequestStatus } from '../../common/enums/loan-request-status.enum';
import { Role } from '../../common/enums/role.enum';

@Entity('loan_request_status_history')
@Index('IDX_loan_status_history_request_created', ['loanRequestId', 'createdAt'])
export class LoanRequestStatusHistory {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ type: 'varchar', length: 36 }) loanRequestId: string;

  @Column({ type: 'enum', enum: LoanRequestStatus, nullable: true }) fromStatus: LoanRequestStatus | null;

  @Column({ type: 'enum', enum: LoanRequestStatus }) toStatus: LoanRequestStatus;

  @Column({ type: 'varchar', length: 36 }) actorId: string;

  @Column({ type: 'enum', enum: Role }) actorRole: Role;

  @Column({ type: 'varchar', length: 1000, nullable: true }) reason: string | null;

  @CreateDateColumn({ type: 'datetime' }) createdAt: Date;
}
