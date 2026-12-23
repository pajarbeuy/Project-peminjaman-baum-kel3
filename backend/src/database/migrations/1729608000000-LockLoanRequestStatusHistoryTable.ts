import { MigrationInterface, QueryRunner } from 'typeorm';

export class LockLoanRequestStatusHistoryTable1729608000000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TRIGGER TR_loan_status_history_no_update
      BEFORE UPDATE ON loan_request_status_history
      FOR EACH ROW
      BEGIN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'Audit log loan_request_status_history bersifat immutable dan tidak dapat diubah.';
      END
    `);

    await queryRunner.query(`
      CREATE TRIGGER TR_loan_status_history_no_delete
      BEFORE DELETE ON loan_request_status_history
      FOR EACH ROW
      BEGIN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'Audit log loan_request_status_history bersifat immutable dan tidak dapat dihapus.';
      END
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TRIGGER IF EXISTS TR_loan_status_history_no_update',
    );
    await queryRunner.query(
      'DROP TRIGGER IF EXISTS TR_loan_status_history_no_delete',
    );
  }
}
