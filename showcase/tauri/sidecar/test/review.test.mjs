// The review card before risky actions (fatia 3), on the real sidekick.mjs driven over stdin like the shell, with a
// scripted model (test/scriptedmodel.mjs) asking for the action: the ask carries a review (kind, where, target and the
// exact text), only a click on Approve says yes (a typed or spoken "yes"/"sim" doesn't), Don't, Esc (no text), Stop
// everything and no answer in time all say no, and the model is told when nobody answered. The card itself
// (jarvis/review-card.js) is checked against a small stand-in DOM. Allow prompts skipped: risky steps still get the card.
// No network. Run: npm test (or JARVIS_LANG=en node test/review.test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fakeHands, isAsk, isDone, killAll, ready, scriptedModel, settle, sidecar } from './scriptedmodel.mjs';

const model = await scriptedModel();
const isCancel = (id) => (m) => m.type === 'ui' && m.msg?.kind === 'cancel_ask' && m.msg.id === id;
let k = 0;

/** One request asking to delete a file with rm: the ask (its review checked), then answer() runs; resolves the tool result. */
async function rmTurn(s, answer, { file = `notes-${++k}.txt` } = {}) {
  const p = path.join(s.home, file), marker = `rm${k}`;
  fs.writeFileSync(p, 'my notes');
  model.queue(marker, 'run_command', { command: `rm ~/${file}` });
  const from = s.out.length;
  s.send({ type: 'voice', text: `delete ${file} [[${marker}]]` });
  const ask = (await s.next(isAsk, `the ask for rm ${file}`, from, 30000)).msg;
  const r = ask.review;
  assert.ok(r, 'a risky command comes with a review');
  assert.equal(r.id, ask.id, 'the review has the ask id');
  assert.equal(r.kind, 'delete', 'rm is a delete');
  assert.equal(r.target, `~/${file}`, 'the file to delete is the target, as typed');
  assert.equal(r.targetKind, 'file');
  assert.equal(r.text, `rm ~/${file}`, 'the exact command is shown');
  assert.equal(r.textKind, 'command');
  assert.ok(r.action && r.app && r.risk, 'what, where and why it is risky');
  await answer(ask, from);
  await s.next(isDone, `the reply after rm ${file}`, from, 30000);
  return { ask, result: model.resultFor(marker) ?? '', gone: !fs.existsSync(p) };
}

try {
  // ---------- answers: only a click on Approve says yes ----------
  {
    const s = await sidecar({ settings: { allowActions: true } });
    await ready(s, model.baseUrl);
    // What the overlay sends (security review A-F6): its window (set by the shell) and the card's nonce.
    const said = (text, via) => async (ask) => s.send({ type: 'answer', id: ask.id, text, ...(via ? { via } : {}), from: 'overlay', nonce: ask.review.nonce });
    for (const [how, answer] of [
      ['typed "yes" (Enter in the field)', said('yes')],
      ['typed "Allow"', said('Allow')],
      ['spoken "yes"', said('yes', 'voice')],
      ['spoken "sim"', said('sim', 'voice')],
      ['Esc (no text)', said(null)],
      ['a click on Don\'t', said(null, 'click')],
      ['"no" by click', said('no', 'click')],
    ]) {
      const t = await rmTurn(s, answer);
      assert.equal(t.gone, false, `${how}: the file is still there`);
      assert.match(t.result, /said no/, `${how}: the model hears no`);
    }
    // A click on Approve: the file goes.
    const t = await rmTurn(s, said('yes', 'click'));
    assert.equal(t.gone, true, 'a click on Approve runs it');
    assert.doesNotMatch(t.result, /said no/);

    // Stop everything with a review open: it's answered no, and the card is taken down.
    {
      const file = `notes-${++k}.txt`, p = path.join(s.home, file);
      fs.writeFileSync(p, 'my notes');
      model.queue('stop', 'run_command', { command: `rm ~/${file}` });
      const from = s.out.length;
      s.send({ type: 'voice', text: `delete ${file} [[stop]]` });
      const ask = (await s.next(isAsk, 'the ask before stopping', from, 30000)).msg;
      assert.ok(ask.review);
      s.send({ type: 'stop_all', via: 'esc2' });
      await s.next(isCancel(ask.id), 'the review taken down on Stop', from);
      s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce }); // too late: it's gone
      await settle(800);
      assert.ok(fs.existsSync(p), 'stopped: the file is still there');
    }
    s.child.kill();
  }

  // ---------- no answer in time: no, and the model is told ----------
  {
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_REVIEW_MS: '700' } });
    await ready(s, model.baseUrl);
    const t = await rmTurn(s, async (ask, from) => { await s.next(isCancel(ask.id), 'the review closing by itself', from, 5000); });
    assert.equal(t.gone, false, 'no answer: the file is still there');
    assert.match(t.result, /didn't answer the review in time/, 'the model is told it timed out');
    s.child.kill();
  }

  // ---------- skip Allow prompts on: rm still gets its card (security review F7); a typed yes is no, a click runs it ----------
  {
    const s = await sidecar({ settings: { allowActions: true, skipAllow: true } });
    await ready(s, model.baseUrl);
    const no = await rmTurn(s, async (ask) => s.send({ type: 'answer', id: ask.id, text: 'yes', from: 'overlay', nonce: ask.review.nonce }));
    assert.equal(no.gone, false, 'skip on: a typed yes still does not run it');
    const yes = await rmTurn(s, async (ask) => s.send({ type: 'answer', id: ask.id, text: 'yes', via: 'click', from: 'overlay', nonce: ask.review.nonce }));
    assert.equal(yes.gone, true, 'skip on: a click on Approve runs it');
    s.child.kill();
  }

  // ---------- a send in another app: the message typed before Send is the text ----------
  {
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-review-hands-')));
    const hands = fakeHands(tmp);
    const s = await sidecar({ settings: { allowActions: true }, env: { JARVIS_HANDS: hands.file } });
    await ready(s, model.baseUrl);
    const message = 'See you at 7pm at the usual place';
    for (const [marker, answer, sent] of [['wa1', { text: 'sim', via: 'voice' }, false], ['wa2', { text: 'yes', via: 'click' }, true]]) {
      model.queue(marker, 'act_in_app', { target: 'WhatsApp', steps: [{ do: 'fill', field: 'Message', text: message }, { do: 'click_text', text: 'Send' }] });
      const steps = () => hands.calls().filter((c) => c[0] === 'act').flatMap((c) => JSON.parse(c[1]).steps.map((x) => x.do)), before = steps().length;
      const from = s.out.length;
      s.send({ type: 'voice', text: `tell Ana I'll see her at 7 [[${marker}]]` });
      const ask = (await s.next(isAsk, 'the ask before Send', from, 30000)).msg;
      const r = ask.review;
      assert.equal(r.kind, 'send', 'a Send click is a send');
      assert.equal(r.app, 'WhatsApp — Ana', 'and whose chat it goes to');
      assert.equal(r.target, 'Send');
      assert.equal(r.targetKind, 'button');
      assert.equal(r.text, message, 'the exact message about to be sent');
      assert.equal(r.textKind, 'message');
      s.send({ type: 'answer', id: ask.id, ...answer, from: 'overlay', nonce: r.nonce });
      await s.next(isDone, 'the reply after Send', from, 30000);
      assert.deepEqual(steps().slice(before), sent ? ['fill', 'click_text'] : [], sent ? 'clicked: the steps ran' : 'not approved: nothing ran');
      if (!sent) assert.match(model.resultFor(marker) ?? '', /said no/);
    }
    s.child.kill();
  }

  // ---------- the card (jarvis/review-card.js), against a small stand-in DOM ----------
  {
    const src = fs.readFileSync(fileURLToPath(new URL('../../../jarvis/review-card.js', import.meta.url)), 'utf8');
    class El {
      constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.style = {}; this.className = ''; this.textContent = ''; this.listeners = {}; this.hidden = false; this.dataset = {}; }
      get childNodes() { return this.children; }
      append(...c) { for (const x of c) this.children.push(typeof x === 'string' ? Object.assign(new El('#text'), { textContent: x }) : x); }
      appendChild(c) { this.append(c); return c; }
      replaceChildren(...c) { this.children = []; this.append(...c); }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return this.attrs[k] ?? null; }
      removeAttribute(k) { delete this.attrs[k]; }
      addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
      removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] ?? []).filter((x) => x !== f); }
      focus() {}
      get classList() { const el = this; return { add: (...c) => { el.className = [...new Set([...el.className.split(' ').filter(Boolean), ...c])].join(' '); }, remove: (...c) => { el.className = el.className.split(' ').filter((x) => x && !c.includes(x)).join(' '); }, contains: (c) => el.className.split(' ').includes(c), toggle: (c, on) => { if (on ?? !el.className.split(' ').includes(c)) el.classList.add(c); else el.classList.remove(c); } }; }
      set innerHTML(v) { if (v === '') this.children = []; else throw new Error('innerHTML with markup: the card must build nodes'); }
      get text() { return [this.textContent, ...this.children.map((c) => c.text)].join(' '); }
      all() { return [this, ...this.children.flatMap((c) => c.all())]; }
    }
    const head = new El('head'), byId = new Map();
    const document = { head, createElement: (t) => new El(t), createTextNode: (t) => Object.assign(new El('#text'), { textContent: t }), getElementById: (id) => byId.get(id) ?? head.all().find((e) => e.id === id) ?? null };
    const window = { BaluLive: { showStatus: 'kept' } };
    vm.runInNewContext(src, { window, document, Node: El, setTimeout, clearTimeout, performance, Date, console });
    assert.equal(window.BaluLive.showStatus, 'kept', 'live-status.js keeps its BaluLive functions');
    assert.equal(typeof window.BaluLive.renderReview, 'function');
    const t = (s) => String(s).replace(/§.*$/, ''); // i18n.js $t in English: the card fills in {0} itself
    const clicks = [], el = new El('div');
    const review = { id: 'a9', kind: 'delete', action: 'Run a command', app: 'Linux', target: '~/notes.txt', targetKind: 'file', text: 'rm ~/notes.txt', textKind: 'command', risk: 'This deletes files.' };
    window.BaluLive.renderReview(el, review, t, (yes, via) => clicks.push([yes, via]));
    const all = el.all(), shown = el.text;
    for (const s of ['Review before deleting', 'Run a command', 'Linux', '~/notes.txt', 'rm ~/notes.txt', 'This deletes files.', 'Approve', 'Decline']) assert.ok(shown.includes(s), `the card shows "${s}"`);
    assert.ok(/delete/.test(all.map((e) => e.className).join(' ')), 'a delete card has the warning look');
    assert.ok(head.all().some((e) => e.tagName === 'STYLE'), 'its styles are added once');
    const button = (label) => all.find((e) => e.tagName === 'BUTTON' && e.text.includes(label));
    const fire = (b, ev) => (b.listeners.click ?? []).concat(b.onclick ? [b.onclick] : []).forEach((f) => f({ preventDefault() {}, stopPropagation() {}, ...ev }));
    await settle(500);
    fire(button('Approve'), { isTrusted: false, detail: 1 });
    fire(button('Approve'), { isTrusted: true, detail: 0 }); // Enter or Space on a focused button: no
    assert.deepEqual(clicks, [], 'only a real mouse click approves');
    el.onkeydown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
    el.onkeydown({ key: ' ', preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(clicks, [], 'Enter does not approve');
    fire(button('Approve'), { isTrusted: true, detail: 1 });
    assert.deepEqual(clicks, [[true, 'click']], 'a mouse click on Approve does');
    fire(button('Decline'), { isTrusted: true, detail: 1 });
    assert.equal(clicks.length, 1, 'one answer per card');
    const again = () => { const e = new El('div'); window.BaluLive.renderReview(e, review, t, (yes, via) => clicks.push([yes, via])); return e; };
    let card = again();
    (card.onkeydown)({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(clicks.at(-1), [false, 'esc'], 'Esc says no');
    card = again();
    fire(card.all().find((e) => e.tagName === 'BUTTON' && e.text.includes('Decline')), { isTrusted: true, detail: 1 });
    assert.deepEqual(clicks.at(-1), [false, 'click'], 'Decline says no');
    card = again();
    const before = clicks.length;
    fire(card.all().find((e) => e.tagName === 'BUTTON' && e.text.includes('Approve')), { isTrusted: true, detail: 1 });
    assert.equal(clicks.length, before, 'a click right as the card shows does not approve');
    // Long text is cut where it shows, and says how much more there is.
    const long = new El('div');
    window.BaluLive.renderReview(long, { ...review, kind: 'send', text: 'x'.repeat(599) + '…', textMore: 900, textKind: 'message' }, t, () => {});
    assert.ok(long.text.includes('+900 more characters not shown'), 'cut text says so');
    assert.ok(long.text.includes('Review before sending'));
    window.BaluLive.renderReview(long, null, t, () => {});
    assert.equal(long.text.trim(), '', 'no review: the card empties');
  }
  console.log('review tests: passed');
} finally {
  killAll();
  model.close();
}
