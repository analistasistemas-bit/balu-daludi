// Every way a plan can write and send in an e-mail the plan opens, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-mail-opens-other-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-opens-other-skip', true, 'to open', true, true);
