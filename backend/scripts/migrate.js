// Applies any pending SQL migrations from src/db/migrations.
import { migrate } from '../src/db/index.js';
import { config } from '../src/config.js';

migrate({ log: true });
console.log(`Database is up to date: ${config.dbPath}`);
