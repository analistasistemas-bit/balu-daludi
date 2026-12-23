// Every way a plan can write and send in an e-mail the plan opens, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-mail-opens-other-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-opens-other-ask', true, 'to open', true, false);
