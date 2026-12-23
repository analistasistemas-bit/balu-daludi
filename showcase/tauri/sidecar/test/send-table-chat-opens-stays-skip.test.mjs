// Every way a plan can write and send in a chat the plan opens, the same one there with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-chat-opens-stays-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-opens-stays-skip', false, 'to open', false, true);
