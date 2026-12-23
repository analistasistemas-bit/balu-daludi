// Every way a plan can write and send in an e-mail that is open already, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-mail-open-other-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-open-other-ask', true, 'open already', true, false);
