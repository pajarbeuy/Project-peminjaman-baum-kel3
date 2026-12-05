import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class CreateLoanRequestStatusHistoryTable1729607800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: 'loan_request_status_history',
      columns: [
        { name: 'id', type: 'varchar', length: '36', isPrimary: true, isGenerated: true, generationStrategy: 'uuid' },
        { name: 'loanRequestId', type: 'varchar', length: '36' },
        { name: 'fromStatus', type: 'enum', enum: ['DRAFT','DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN','SELESAI','DITOLAK'], isNullable: true },
        { name: 'toStatus', type: 'enum', enum: ['DRAFT','DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN','SELESAI','DITOLAK'] },
        { name: 'actorId', type: 'varchar', length: '36' },
        { name: 'actorRole', type: 'enum', enum: ['MAHASISWA','TU','BAUM_STAFF','KABAG_UMUM','KABIRO'] },
        { name: 'reason', type: 'varchar', length: '1000', isNullable: true },
        { name: 'createdAt', type: 'datetime', default: 'CURRENT_TIMESTAMP' },
      ],
      indices: [{ name: 'IDX_loan_status_history_request_created', columnNames: ['loanRequestId', 'createdAt'] }],
      foreignKeys: [{ name: 'FK_loan_status_history_request', columnNames: ['loanRequestId'], referencedTableName: 'loan_requests', referencedColumnNames: ['id'], onDelete: 'RESTRICT' }],
    }), true);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('loan_request_status_history');
  }
}
