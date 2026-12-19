/**
 * Seed Script: Membuat akun default untuk staf TU dan BAUM.
 *
 * Akun-akun ini TIDAK bisa dibuat melalui endpoint publik /auth/register
 * (yang hanya untuk Mahasiswa).
 *
 * Cara menjalankan:
 *   npx ts-node src/database/seeds/seed-staff.ts
 *
 * PENTING:
 * - Ganti email dan password sebelum menjalankan di lingkungan production.
 * - Jangan commit password nyata ke repository (gunakan .env atau vault).
 * - Script ini idempotent: jika email sudah ada, baris tersebut di-skip.
 */

import 'dotenv/config';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from '../../../src/users/entities/user.entity';
import { Role } from '../../../src/common/enums/role.enum';

const BCRYPT_SALT_ROUNDS = 12;

type StaffSeedAccount = Partial<User> & { legacyEmail?: string };

/**
 * Daftar akun staf yang akan di-seed.
 * Sesuaikan dengan data nyata sebelum menjalankan di server.
 */
const STAFF_ACCOUNTS: StaffSeedAccount[] = [
  // ── TU Fakultas ─────────────────────────────────────────────────────────────
  {
    email: 'tu.fiksi@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU Fakultas Fiksi',
    role: Role.TU,
    // UUID Fakultas Fiksi dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000001',
    nim: null,
  },
  {
    email: 'tu.fti@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU Fakultas Teknik & Informatika',
    role: Role.TU,
    // UUID Fakultas FTI dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000002',
    nim: null,
  },
  {
    email: 'tu.fasos@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU FASOS',
    role: Role.TU,
    // UUID FASOS dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000003',
    nim: null,
  },
  {
    email: 'tu.fe@ukri.ac.id',
    legacyEmail: 'tu.fekon@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU FE',
    role: Role.TU,
    // UUID FE dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000004',
    nim: null,
  },
  {
    email: 'tu.paperta@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU PAPERTA',
    role: Role.TU,
    // UUID PAPERTA dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000005',
    nim: null,
  },
  {
    email: 'tu.ftsp@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU FTSP',
    role: Role.TU,
    // UUID FTSP dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000006',
    nim: null,
  },
  {
    email: 'tu.fmipa@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU FMIPA',
    role: Role.TU,
    // UUID FMIPA dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000007',
    nim: null,
  },
  {
    email: 'tu.hukum@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf TU Fakultas Hukum',
    role: Role.TU,
    // UUID Fakultas Hukum dari seed-faculties.ts untuk pengembangan lokal.
    fakultasId: 'a1000000-0000-4000-8000-000000000008',
    nim: null,
  },
  // ── BAUM Staff ───────────────────────────────────────────────────────────────
  {
    email: 'baum.staf@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Staf BAUM UKRI',
    role: Role.BAUM_STAFF,
    fakultasId: null,
    nim: null,
  },
  // ── Kabag Umum ───────────────────────────────────────────────────────────────
  {
    email: 'kabag.umum@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Kepala Bagian Umum UKRI',
    role: Role.KABAG_UMUM,
    fakultasId: null,
    nim: null,
  },
  // ── Kabiro ───────────────────────────────────────────────────────────────────
  {
    email: 'kabiro.umum@ukri.ac.id',
    password: 'GantiPassword1!',
    namaLengkap: 'Kepala Biro Umum & Kepegawaian UKRI',
    role: Role.KABIRO,
    fakultasId: null,
    nim: null,
  },
];

async function seed(): Promise<void> {
  const dataSource = new DataSource({
    type: 'mysql',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USERNAME ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_DATABASE ?? 'peminjaman_ukri',
    entities: [User],
    synchronize: false,
  });

  await dataSource.initialize();
  const usersRepo = dataSource.getRepository(User);

  console.log('🌱  Memulai seed akun staf...\n');

  for (const account of STAFF_ACCOUNTS) {
    const { legacyEmail, ...accountData } = account;
    const existing = await usersRepo.findOne({
      where: { email: accountData.email },
    });

    if (existing) {
      if (existing.role === Role.TU && existing.fakultasId?.startsWith('GANTI_DENGAN_UUID_') && accountData.fakultasId) {
        existing.fakultasId = accountData.fakultasId;
        await usersRepo.save(existing);
        console.log(`Diperbarui cakupan fakultas seed: ${accountData.email}`);
        continue;
      }
      console.log(`⏭️   Di-skip (sudah ada): ${accountData.email}`);
      continue;
    }

    if (legacyEmail) {
      const legacy = await usersRepo.findOne({
        where: { email: legacyEmail },
      });

      if (
        legacy &&
        legacy.role === Role.TU &&
        legacy.fakultasId === accountData.fakultasId
      ) {
        legacy.email = accountData.email!;
        legacy.namaLengkap = accountData.namaLengkap!;
        await usersRepo.save(legacy);
        console.log(
          `🔄  Diperbarui [${accountData.role}]: ${legacyEmail} -> ${accountData.email} (${accountData.namaLengkap})`,
        );
        continue;
      }
    }

    const hashed = await bcrypt.hash(accountData.password!, BCRYPT_SALT_ROUNDS);
    await usersRepo.save(
      usersRepo.create({ ...accountData, password: hashed }),
    );
    console.log(`✅  Dibuat [${accountData.role}]: ${accountData.email}`);
  }

  console.log('\n🎉  Seed selesai.');
  await dataSource.destroy();
}

seed().catch((err) => {
  console.error('❌  Seed gagal:', err);
  process.exit(1);
});
