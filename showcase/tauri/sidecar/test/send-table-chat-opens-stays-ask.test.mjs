// Every way a plan can write and send in a chat the plan opens, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-chat-opens-stays-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-opens-stays-ask', false, 'to open', false, false);
