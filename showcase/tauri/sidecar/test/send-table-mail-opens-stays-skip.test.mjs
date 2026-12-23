// Every way a plan can write and send in an e-mail the plan opens, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-mail-opens-stays-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-opens-stays-skip', true, 'to open', false, true);
