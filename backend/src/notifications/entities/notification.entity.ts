import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { NotificationType } from '../../common/enums/notification-type.enum';
import { LoanRequestStatus } from '../../common/enums/loan-request-status.enum';
import { Role } from '../../common/enums/role.enum';

@Entity('notifications')
@Index('IDX_notifications_recipient_created', ['recipientId', 'createdAt'])
@Index('IDX_notifications_recipient_read_created', [
  'recipientId',
  'isRead',
  'createdAt',
])
@Index('IDX_notifications_request', ['loanRequestId'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  recipientId: string;

  @Column({ type: 'varchar', length: 36 })
  loanRequestId: string;

  @Column({
    type: 'enum',
    enum: NotificationType,
    default: NotificationType.KEPUTUSAN_AKHIR_DIKETAHUI,
  })
  type: NotificationType;

  @Column({
    type: 'enum',
    enum: LoanRequestStatus,
  })
  decisionStatus: LoanRequestStatus;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'varchar', length: 1000 })
  message: string;

  @Column({ type: 'varchar', length: 36 })
  actorId: string;

  @Column({ type: 'enum', enum: Role })
  actorRole: Role;

  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  @Column({ type: 'datetime', nullable: true })
  readAt: Date | null;

  @Column({ type: 'boolean', default: false })
  isAcknowledged: boolean;

  @Column({ type: 'datetime', nullable: true })
  acknowledgedAt: Date | null;

  @Column({ type: 'varchar', length: 36, nullable: true })
  acknowledgedBy: string | null;

  @CreateDateColumn({ type: 'datetime' })
  createdAt: Date;
}
