import 'reflect-metadata';
import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Faculty } from '../faculties/entities/faculty.entity';
import { Program } from '../programs/entities/program.entity';
import { Room } from '../rooms/entities/room.entity';
import { Lab } from '../labs/entities/lab.entity';
import { Item } from '../items/entities/item.entity';
import { LoanRequest } from '../loan-requests/entities/loan-request.entity';
import { LoanRequestItem } from '../loan-requests/entities/loan-request-item.entity';
import { LoanDocument } from '../loan-requests/entities/loan-document.entity';
import { LoanRequestStatusHistory } from '../loan-requests/entities/loan-request-status-history.entity';
import { StockMovement } from '../stock/entities/stock-movement.entity';
import { Notification } from '../notifications/entities/notification.entity';

const isCompiledJs = __filename.endsWith('.js');

/**
 * DataSource untuk TypeORM CLI (dev via tsx maupun produksi via node pada dist/).
 * Menggunakan __filename/__dirname agar glob migrasi hanya memuat .js pada dist/
 * (tidak mencocokkan .d.ts) dan .ts saat dijalankan di pengembangan lokal/CI.
 */
export default new DataSource({
  type: 'mysql',
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  username: process.env.DB_USERNAME ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_DATABASE ?? 'peminjaman_ukri',
  entities: [
    User,
    Faculty,
    Program,
    Room,
    Lab,
    Item,
    LoanRequest,
    LoanRequestItem,
    LoanDocument,
    LoanRequestStatusHistory,
    StockMovement,
    Notification,
  ],
  migrations: [join(__dirname, 'migrations', isCompiledJs ? '*.js' : '*.ts')],
  synchronize: false,
});
