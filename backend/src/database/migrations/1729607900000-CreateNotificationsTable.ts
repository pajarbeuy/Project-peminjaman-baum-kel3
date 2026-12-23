import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class CreateNotificationsTable1729607900000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'notifications',
        columns: [
          {
            name: 'id',
            type: 'varchar',
            length: '36',
            isPrimary: true,
            isGenerated: true,
            generationStrategy: 'uuid',
          },
          { name: 'recipientId', type: 'varchar', length: '36' },
          { name: 'loanRequestId', type: 'varchar', length: '36' },
          {
            name: 'type',
            type: 'enum',
            enum: ['KEPUTUSAN_AKHIR_DIKETAHUI'],
            default: "'KEPUTUSAN_AKHIR_DIKETAHUI'",
          },
          {
            name: 'decisionStatus',
            type: 'enum',
            enum: ['DISETUJUI', 'DITOLAK'],
          },
          { name: 'title', type: 'varchar', length: '255' },
          { name: 'message', type: 'varchar', length: '1000' },
          { name: 'actorId', type: 'varchar', length: '36' },
          {
            name: 'actorRole',
            type: 'enum',
            enum: ['MAHASISWA', 'TU', 'BAUM_STAFF', 'KABAG_UMUM', 'KABIRO'],
          },
          { name: 'isAcknowledged', type: 'boolean', default: false },
          { name: 'acknowledgedAt', type: 'datetime', isNullable: true },
          {
            name: 'acknowledgedBy',
            type: 'varchar',
            length: '36',
            isNullable: true,
          },
          { name: 'createdAt', type: 'datetime', default: 'CURRENT_TIMESTAMP' },
        ],
        indices: [
          {
            name: 'IDX_notifications_recipient_created',
            columnNames: ['recipientId', 'createdAt'],
          },
          {
            name: 'IDX_notifications_request',
            columnNames: ['loanRequestId'],
          },
        ],
        foreignKeys: [
          {
            name: 'FK_notifications_recipient',
            columnNames: ['recipientId'],
            referencedTableName: 'users',
            referencedColumnNames: ['id'],
            onDelete: 'RESTRICT',
          },
          {
            name: 'FK_notifications_loan_request',
            columnNames: ['loanRequestId'],
            referencedTableName: 'loan_requests',
            referencedColumnNames: ['id'],
            onDelete: 'RESTRICT',
          },
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('notifications');
  }
}
