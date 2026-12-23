// Every way a plan can write and send in a chat the plan opens, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-chat-opens-other-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-opens-other-ask', false, 'to open', true, false);
