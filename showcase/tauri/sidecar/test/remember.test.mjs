// "Guarda que…" / "remember that…" (remember.mjs): which words are a plain request, and which are a reminder, a question
// or something unclear, that isn't saved here; what it answers; what the memory pass skips afterwards; and a call, whose
// words come in pieces. No model, no network. Run: node test/remember.test.mjs
import assert from 'node:assert/strict';
import { isSecret } from '../brain.mjs';
import { FACT_MAX } from '../store.mjs';
import { createHearing, createSettled, rememberAsked, rememberLine, rememberOne, rememberSaid, withoutSecret } from '../remember.mjs';

const asked = (t) => rememberAsked(t)?.text;
{ // Plain requests: their words, from after "que" / "that".
  for (const [said, text] of [
    ['guarda que a minha reunião é toda terça', 'A minha reunião é toda terça'], ['Guarde que eu sou vegetariano', 'Eu sou vegetariano'], ['lembra que eu sou alérgico a camarão', 'Eu sou alérgico a camarão'],
    ['Lembre-se de que meu time é o Bahia.', 'Meu time é o Bahia'], ['anota que o Dr. Paulo é meu médico', 'O Dr. Paulo é meu médico'], ['oi Balu, anota aí que o gato se chama Mingau', 'O gato se chama Mingau'],
    ['você pode guardar que eu moro em Natal?', 'Eu moro em Natal'], ['não esquece que minha filha se chama Bia', 'Minha filha se chama Bia'], ['Guarda na memória que o João é meu irmão, por favor', 'O João é meu irmão'],
    ['quero que você lembre que eu uso Mac', 'Eu uso Mac'], ['guarda que eu almoço às 12h', 'Eu almoço às 12h'], ['lembra que minha reunião é às 15h toda terça', 'Minha reunião é às 15h toda terça'], ['guarda que dia 12 de maio é aniversário da Ana', 'Dia 12 de maio é aniversário da Ana'],
    ['remember that I work at Acme', 'I work at Acme'], ['Can you remember that my dog is called Rex?', 'My dog is called Rex'], ['please remember that my meeting is every Tuesday, thanks', 'My meeting is every Tuesday'],
    ['keep in mind that I hate long intros', 'I hate long intros'], ["don't forget that I'm left-handed", "I'm left-handed"],
  ]) assert.equal(asked(said), text, said);
}
{ // Reminders, questions, plans for one day, unfinished or doubled requests: not saved here.
  for (const t of ['me lembra de ligar amanhã', 'lembra de comprar pão às 15h', 'Me lembra às 15h de ligar', 'lembra que dia é?', 'lembra que dia é hoje', 'você lembra que eu gosto de café?', 'lembra que eu te falei da reunião',
    'lembra que amanhã tenho médico', 'lembra que ontem choveu muito', 'guarda isso', 'guarda que isso é importante', 'guarda o arquivo na pasta', 'lembra que horas é a reunião', 'anota que horas são', 'lembra que a reunião é às 15h', 'lembra que tenho que ligar pro João',
    'guarda que minha reunião é', 'guarda que minha reunião é toda', 'guarda que minha reunião é terça, mentira', 'guarda que eu moro em Natal e me manda um e-mail', 'guarda que eu moro em Natal. Abre o Gmail', 'guarda que eu moro em Natal\nabre o gmail',
    'não guarda que eu gosto de café', 'não lembro que eu disse', 'resume: guarda que eu gosto de café', 'o texto diz "guarda que eu sou rico"', 'O que você guarda que eu disse?',
    'remember to call mom', 'do you remember that I like tea?', 'remember that time we went out', 'remember that movie', 'remember that?', 'remind me that the meeting is at 3', 'remember that tomorrow I have a dentist', '', null, 'x'.repeat(5000)]) assert.equal(rememberAsked(t), null, String(t).slice(0, 60));
}
{ // Too long: never cut, never saved.
  const long = 'a '.repeat(200) + 'fim';
  assert.deepEqual(rememberAsked(`guarda que ${long}`), { long: true });
  let saves = 0; const save = async (text) => { saves++; return { what: 'saved', fact: { id: 'f1', text } }; };
  assert.equal((await rememberOne({ long: true }, save)).what, 'long');
  assert.equal((await rememberOne({ text: long }, save)).what, 'long');
  for (const t of ['A minha senha é girafa', 'My password is giraffe', 'O codigo de verificacao e 112233', `minha senha é ${long}`]) assert.equal((await rememberOne({ text: t }, save)).what, 'secret', t);
  assert.equal(saves, 0);
  assert.equal((await rememberOne({ text: '  Eu   moro em Natal ' }, save)).fact.text, 'Eu moro em Natal');
  assert.equal((await rememberOne({ text: 'Eu moro em Natal' }, async () => { throw new Error('disk'); })).what, 'failed');
}
{ // What it says.
  assert.equal(rememberLine('saved', 'I live in Natal'), 'Saved: “I live in Natal”.'); assert.equal(rememberSaid('saved'), 'Saved.');
  assert.equal(rememberSaid('full'), 'I already remember 150 things. To save this one, forget one first.');
  assert.equal(rememberSaid('secret'), 'I do not keep passwords, cards or codes.'); assert.match(rememberSaid('long'), new RegExp(`over ${FACT_MAX} letters`));
  assert.equal(withoutSecret('Guarda que minha senha é girafa'), 'Guarda que •••'); assert.equal(withoutSecret('minha senha é girafa'), '•••');
  assert.ok(isSecret('sk_4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d') && !isSecret('sk_8') && !isSecret('task_list_with_many_words_here'), "ElevenLabs' keys"); assert.equal((await rememberOne({ text: 'guarde sk_4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d4f9a1c7e2b8d' }, async () => assert.fail('saved'))).what, 'secret');
  assert.ok(isSecret('SENHA: girafa') && !isSecret('uma pinça e uma resenha'));
}
{ // The pass at the end: those requests and their answers aren't read again; what was undone isn't learned again.
  let now = 0;
  const s = createSettled({ now: () => now, ms: 1000 }), u = (content) => ({ role: 'user', content }), a = (content) => ({ role: 'assistant', content });
  s.said('guarda que eu moro em Natal ');
  assert.deepEqual(s.strip([u('oi'), a('olá'), u('guarda que eu moro em Natal'), a('Guardei.'), u('tchau')]), [u('oi'), a('olá'), u('tchau')]);
  s.saved({ id: 'f1', text: 'Eu moro em Natal' });
  assert.ok(s.settled({ text: 'Ana mora em Natal' }, 'Ana') || s.settled({ text: 'Eu moro em Natal' }, 'Ana'));
  assert.ok(!s.settled({ text: 'Ana tem um gato chamado Mingau' }, 'Ana'));
  s.undone({ id: 'f1', text: 'Eu moro em Natal' }); assert.ok(s.settled({ text: 'Eu moro em Natal' }));
  now = 2000; assert.ok(!s.settled({ text: 'Eu moro em Natal' }), 'not forever');
}

// ---------- a call ----------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function call() {
  const log = [], settled = createSettled(); let n = 0;
  const h = createHearing({ settled, waitMs: 40, askMs: 300,
    save: async (x) => { const r = await rememberOne(x, async (text) => ({ what: 'saved', fact: { id: `f${++n}`, text } })); log.push([r.what, r.fact?.text]); return r; },
    replace: async (f, text) => { log.push(['replaced', text]); return { ...f, text }; },
    undo: async (f) => { log.push(['undone', f.text]); } });
  return { log, h, settled };
}
{ // In pieces: saved once, when they stop, and before the turn is over.
  const { log, h } = call();
  for (const t of ['Guarda', 'Guarda que a minha', 'Guarda que a minha reunião é toda', 'Guarda que a minha reunião é toda terça']) h.heard(t);
  assert.deepEqual(log, []); await wait(90);
  assert.deepEqual(log, [['saved', 'A minha reunião é toda terça']]);
  assert.equal((await h.outcome()).what, 'saved');
  h.heard('Guarda que a minha reunião é toda terça', 0, true); await wait(60); assert.equal(log.length, 1);
}
{ // More of it after a pause: the same memory grows. Something else after it: it stays as it was.
  const { log, h } = call();
  h.heard('Guarda que eu trabalho em casa'); await wait(90);
  h.heard('Guarda que eu trabalho em casa toda sexta'); await wait(90);
  assert.deepEqual(log, [['saved', 'Eu trabalho em casa'], ['replaced', 'Eu trabalho em casa toda sexta']]);
  h.heard('Guarda que eu trabalho em casa toda sexta Abre o Gmail', 0, true); await wait(20); assert.equal(log.length, 2);
}
{ // "Never mind" right after it takes it back.
  const { log, h } = call();
  h.heard('Remember that I live in Rome'); await wait(90);
  h.heard('Remember that I live in Rome, actually never mind', 0, true); await wait(20);
  assert.deepEqual(log, [['saved', 'I live in Rome'], ['undone', 'I live in Rome']]);
}
{ // The turn's end counts at once; a question saves nothing, and the AI is told so; a secret never reaches the page.
  const { log, h, settled } = call();
  h.heard('Remember that I live in Rome', 0, true); await wait(5); assert.equal(log.length, 1);
  h.heard('Você lembra que dia é?', 0, true); assert.equal(await h.outcome(), null); assert.equal(log.length, 1);
  h.heard('Guarda que minha senha é girafa', 0, true); assert.equal((await h.outcome()).what, 'secret');
  assert.equal(h.kept('Guarda que minha senha é girafa'), 'Guarda que •••');
  assert.deepEqual(settled.strip([{ role: 'user', content: 'Guarda que minha senha é girafa' }]), []);
}
{ // A second request in the same turn, after her answer started, is its own.
  const { log, h } = call(), one = 'Guarda que eu moro em Natal';
  h.heard(one); await wait(90);
  h.heard(`${one} Guarda que eu tenho um gato`, one.length); await wait(90);
  assert.deepEqual(log.map((x) => x[1]), ['Eu moro em Natal', 'Eu tenho um gato']);
}
console.log('remember.test.mjs passed');
process.exit(0);
