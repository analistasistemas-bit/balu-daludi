// Every way a plan can write and send in an e-mail that is open already, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-mail-open-other-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-open-other-skip', true, 'open already', true, true);
