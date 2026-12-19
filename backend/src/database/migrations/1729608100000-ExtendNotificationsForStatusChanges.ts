import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendNotificationsForStatusChanges1729608100000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE notifications
      MODIFY COLUMN type ENUM('KEPUTUSAN_AKHIR_DIKETAHUI', 'PERUBAHAN_STATUS') NOT NULL DEFAULT 'KEPUTUSAN_AKHIR_DIKETAHUI',
      MODIFY COLUMN decisionStatus ENUM('DRAFT','DIAJUKAN','DIVERIFIKASI_TU','DIPROSES_BAUM','DISETUJUI','DIKELUARKAN','SELESAI','DITOLAK') NOT NULL,
      ADD COLUMN isRead BOOLEAN NOT NULL DEFAULT false AFTER actorRole,
      ADD COLUMN readAt DATETIME NULL AFTER isRead
    `);

    await queryRunner.query(`
      CREATE INDEX IDX_notifications_recipient_read_created
      ON notifications (recipientId, isRead, createdAt)
    `);

    await queryRunner.query(`
      UPDATE notifications
      SET isRead = isAcknowledged, readAt = acknowledgedAt
      WHERE isAcknowledged = true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IDX_notifications_recipient_read_created ON notifications
    `);

    await queryRunner.query(`
      ALTER TABLE notifications
      DROP COLUMN readAt,
      DROP COLUMN isRead,
      MODIFY COLUMN decisionStatus ENUM('DISETUJUI', 'DITOLAK') NOT NULL,
      MODIFY COLUMN type ENUM('KEPUTUSAN_AKHIR_DIKETAHUI') NOT NULL DEFAULT 'KEPUTUSAN_AKHIR_DIKETAHUI'
    `);
  }
}
