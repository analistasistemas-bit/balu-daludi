// Every way a plan can write and send in a chat that is open already, another one opened with the card up (sendtable.mjs),
// with Skip Allow prompts off. Run: node test/send-table-chat-open-other-ask.test.mjs
import { table } from './sendtable.mjs';

await table('send-table-chat-open-other-ask', false, 'open already', true, false);
