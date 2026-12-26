// find_in_app and the note about a place in Balu (findapp.mjs): what they say, where the tool goes, how Live gets it, and
// that the question never reaches the log. Run: node test/findapp.test.mjs
import assert from 'node:assert/strict';
import { toolsFor } from '../agents.mjs';
import { createAppAsk } from '../appask.mjs';
import { SAFE_TOOLS } from '../bridge.mjs';
import { appHere, findInAppTool, placeNote, signInPath, stripPlace } from '../findapp.mjs';
import { I18N } from '../i18n.mjs';
import { LITE_TOOLS, liteSystem } from '../lite.mjs';
import { liveDeclarations } from '../livebrain.mjs';
import { createLiveClaude } from '../liveclaude.mjs';
import { redactArgs, toolLog } from '../safety.mjs';

const find = (question) => findInAppTool.execute({ question });
const Q = 'onde que fica a opção palavra de ativação?', PAGE = 'Estou na página de escuta, aí eu vou aonde aqui para ver a palavra de ativação?';

{ // The tool: the path as on the screen, in the app's language, what it does, and a plain "not found".
  I18N.set('pt-BR');
  let r = await find('palavra de ativação');
  assert.match(r, /^- Escuta > Mãos livres > Palavra de ativação \(chave de ligar e desligar; .*“Ei Balu”/m); assert.match(r, /Say the path exactly as written/);
  assert.match(await find('modo escuro'), /^NOT FOUND in Balu's app/);
  assert.match(await find('entrar na conta Claude'), /^- Modelo > Contas \(aba\)$/m, 'not what another item that points there says');
  assert.equal(signInPath(), 'Modelo > Contas');
  I18N.set('en');
  r = await find('wake word'); assert.match(r, /^- Listening > Hands-free > Wake word \(on\/off switch; .*“Hey Balu”/m);
  assert.match(await find('dark mode'), /^NOT FOUND/); assert.equal(signInPath(), 'Model > Accounts');
}

{ // The note: only for a question about a place; the same words again get the same one; none for ordinary talk.
  I18N.set('pt-BR');
  const ask = createAppAsk(appHere), one = placeNote(ask.check(Q));
  assert.match(one, /^Exact place in Balu: Escuta > Mãos livres > Palavra de ativação \(.*answer only with this, the path as written and no other step$/); assert.doesNotMatch(one, /\n/);
  assert.equal(placeNote(ask.check(Q)), one); assert.match(placeNote(ask.check(PAGE)), /^Exact place in Balu: Escuta > Mãos livres > Palavra de ativação \(/);
  for (const t of ['Quanto é doze vezes sete?', 'Onde fica Recife?', 'onde fica o modo escuro?', '']) assert.equal(placeNote(createAppAsk(appHere).check(t)), '', t);
  assert.equal(placeNote(null), '');
  assert.equal(stripPlace(`${Q}\n(${one})`), Q); assert.equal(stripPlace(Q), Q);
}

{ // Where it goes: the agents that work with files and the web (never the operator), the bridge, Lite. In a call she waits for it.
  for (const type of ['maker', 'researcher', 'organizer', 'operator']) assert.equal(toolsFor(type, [findInAppTool]).length, type === 'operator' ? 0 : 1, type);
  assert(SAFE_TOOLS.has('find_in_app')); assert(LITE_TOOLS.has('find_in_app'));
  const o = { name: 'BALU', body: 'a sleek assistant', user: 'Sam', version: '1.3.1', panel: 'the panel', voice: false };
  assert.match(liteSystem(o), /Where something is in Balu: call find_in_app and answer only with the path it gives/);
  const [{ functionDeclarations: [d] }] = liveDeclarations([findInAppTool]); assert.equal(d.name, 'find_in_app'); assert.equal(d.behavior, 'BLOCKING');
}

{ // The log has how long the question was, never the question.
  assert.deepEqual(redactArgs('find_in_app', { question: Q }), { question: `[${Q.length} chars]` });
  assert.doesNotMatch(JSON.stringify(toolLog({ turn: 1, id: 'a', name: 'find_in_app', args: { question: Q } })), /ativação/);
}

{ // ask_claude in a call: the path goes with the question (Claude has no tools there); any other question goes as it is.
  const asked = [], query = ({ prompt }) => Object.assign((async function* () {
    const m = await prompt[Symbol.asyncIterator]().next(); asked.push(m.value.message.content.map((p) => p.text).join('\n'));
    yield { type: 'system', subtype: 'init', session_id: 's' };
    yield { type: 'stream_event', parent_tool_use_id: null, session_id: 's', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } } };
    yield { type: 'assistant', parent_tool_use_id: null, message: { id: 'm', model: 'x', content: [{ type: 'text', text: 'ok' }] } };
    yield { type: 'result', subtype: 'success', is_error: false, result: 'ok', session_id: 's' };
  })(), { interrupt: async () => {}, close: () => {} });
  const opts = { route: async () => ({ executable: '/bin/claude', env: { HOME: '/tmp/nobody' } }), cwd: '/tmp', query, startup: async () => null };
  const run = async (question, place) => { const live = createLiveClaude({ ...opts, ...(place ? { place } : {}) }); await live.tools.find((t) => t.name === 'ask_claude').execute({ question, context: 'Uma chamada.' }, {}); live.close?.(); return asked.at(-1); };
  const place = (q) => createAppAsk(appHere).check(q);
  const before = `Quanto é doze vezes sete?\n\nContext from the call:\nUma chamada.`;
  assert.equal(await run('Quanto é doze vezes sete?', place), before); assert.equal(await run('Quanto é doze vezes sete?'), before);
  assert.equal(await run(Q, place), `${Q}\n\nContext from the call:\nUma chamada.\n(${placeNote(place(Q))})`);
  // Not signed in: she's told where that really is.
  const out = createLiveClaude({ ...opts, route: async () => null });
  await assert.rejects(out.tools.find((t) => t.name === 'ask_claude').execute({ question: Q }, {}), /in the panel, at Modelo > Contas/);
}

{ // The wake word's name in what a place does is the one in use; text that waits for anything else is still left out.
  I18N.set('pt-BR'); const it = globalThis.BALU_TUTORIAL.items.find((i) => i.title?.pt === 'Palavra de ativação'), own = it.text.pt;
  it.text.pt = 'Diga “Ei {tecla}” e fale. Mais.'; assert.doesNotMatch(await find('palavra de ativação'), /what it does/);
  it.text.pt = 'Diga “Ei {wake}” e fale. Mais.'; assert.match(await find('palavra de ativação'), /what it does: Diga “Ei Balu” e fale\./);
  appHere.wake = () => "A$&$'"; assert.match(await find('palavra de ativação'), /“Ei A\$&\$'”/, 'a name is never read as a pattern');
  appHere.wake = () => 'Neide'; assert.match(await find('palavra de ativação'), /what it does: Diga “Ei Neide” e fale\./); it.text.pt = own; appHere.wake = () => 'Balu';
}
{ // What isn't on their screen: the note and the tool say what it asks for and where; a button that is off, too.
  appHere.conds = () => ({ composioKey: false, moreApps: false, on: [] });
  const [r, n] = [await find('Trello'), placeNote(createAppAsk(appHere).check('onde conecto o Trello no Balu?'))];
  for (const x of [r, n]) { assert.match(x, /Recursos > Conexões > Conectar um app \([^)]*“Trello”, is not on their screen now: só aparece na lista depois de usar esse app aqui; this path is itself where to ask/); assert.doesNotMatch(x, /Mais apps >|Composio|do that first/); }
  assert.doesNotMatch(n, /say what it asks for too/); assert.match(placeNote(createAppAsk(appHere).check('onde conecto o Gmail no Balu?')), /say what it asks for too/); assert.match(await find('Gmail'), /só funciona depois de salvar uma chave do Composio; that is done in Janela grande > Conexões > Sua chave do Composio/);
  appHere.conds = () => undefined;
}

console.log('findapp: all passed');
process.exit(0);
