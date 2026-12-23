// Every way a plan can write and send in a chat that is open already, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-chat-open-stays-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-open-stays-ask', false, 'open already', false, false);
