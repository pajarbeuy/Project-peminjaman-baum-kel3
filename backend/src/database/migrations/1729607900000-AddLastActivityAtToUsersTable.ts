import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddLastActivityAtToUsersTable1729607900000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'users',
      new TableColumn({
        name: 'lastActivityAt',
        type: 'datetime',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('users', 'lastActivityAt');
  }
}
