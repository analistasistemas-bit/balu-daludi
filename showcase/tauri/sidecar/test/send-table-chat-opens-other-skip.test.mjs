// Every way a plan can write and send in a chat the plan opens, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-chat-opens-other-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-opens-other-skip', false, 'to open', true, true);
