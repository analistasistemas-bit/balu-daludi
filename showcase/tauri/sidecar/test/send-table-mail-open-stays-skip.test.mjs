// Every way a plan can write and send in an e-mail that is open already, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-mail-open-stays-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-open-stays-skip', true, 'open already', false, true);
