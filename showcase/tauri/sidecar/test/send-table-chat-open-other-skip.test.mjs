// Every way a plan can write and send in a chat that is open already, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts on. Run: node test/send-table-chat-open-other-skip.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-open-other-skip', false, 'open already', true, true);
