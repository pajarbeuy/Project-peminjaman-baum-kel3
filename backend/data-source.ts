/**
 * Re-export DataSource dari src/database/data-source.ts untuk kompatibilitas
 * perintah pengembangan lokal & CI (`npm run migration:run` dengan `-d data-source.ts`).
 */
export { default } from './src/database/data-source';
