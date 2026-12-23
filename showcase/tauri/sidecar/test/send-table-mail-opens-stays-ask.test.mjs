// Every way a plan can write and send in an e-mail the plan opens, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-mail-opens-stays-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-opens-stays-ask', true, 'to open', false, false);
