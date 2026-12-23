// Every way a plan can write and send in an e-mail that is open already, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-mail-open-stays-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-mail-open-stays-ask', true, 'open already', false, false);
