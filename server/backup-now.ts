/** Manual backup: `npm run backup` (the server also makes one every day by itself). */
import 'dotenv/config';
import { backupNow } from './db';

const file = backupNow();
console.log(file ? `Backup written: ${file}` : 'Backup failed — see the error above.');
process.exit(file ? 0 : 1);
