// A card refused with Esc says so: in Recent and on the conversation's card ("Declined with Esc"), and for a moment on
// the screen, because Esc is caught whatever app they're in. A no given another way is "Declined", never a failure;
// in the big window's Conversation and What just happened too; one nobody answered in time is "No answer", in those and in Recent, as gray; a real failure still says it couldn't finish, and what the AI is told is the same as for any no. The real sidecar
// with a scripted model, then the real overlay and big window in a real Chrome (none: skipped, or fails with
// BALU_REQUIRE_CHROME=1). No network. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bigWindow, chrome, panelWindow } from './chromewindow.mjs';
import { isAsk, isDone, killAll, ready, scriptedModel, sidecar } from './scriptedmodel.mjs';

const model = await scriptedModel(), browser = await chrome();
const WORDS = {
  en: { no: 'Declined', none: 'No answer', recentLate: 'No answer: running a command', notThis: /Didn't work|Cancelled|Not approved/, late: "No answer on the review card in time, so it wasn't done.", esc: 'Declined with Esc', recentEsc: 'Declined with Esc: running a command', recentNo: 'Declined: running a command', failed: /^Couldn't finish: read /, said: "You said no, so it wasn't done." },
  'pt-BR': { no: 'Recusado', none: 'Sem resposta', recentLate: 'Sem resposta: rodando um comando', notThis: /Não deu certo|Cancelada|Não aprovada/, late: 'Ninguém respondeu', esc: 'Recusado com Esc', recentEsc: 'Recusado com Esc: rodando um comando', recentNo: 'Recusado: rodando um comando', failed: /^Não deu para terminar: /, said: 'Você disse não, então não foi feito.' },
};
let k = 0;
/** One request to delete a file, its card answered by answer(ask): Recent's newest lines, the conversation's card and what the AI heard. then: a call the AI makes next. */
async function rm(s, answer, then) {
  const file = `esc-${++k}.txt`, marker = `esc${k}`, from = s.out.length;
  fs.writeFileSync(path.join(s.home, file), 'my notes');
  model.queue(marker, 'run_command', { command: `rm ~/${file}` });
  if (then) model.queue(`${marker}>`, ...then);
  s.send({ type: 'voice', text: `delete ${file} [[${marker}]]` });
  const ask = (await s.next(isAsk, `the card for ${file}`, from, 30000)).msg;
  await answer(ask);
  await s.next(isDone, `the reply after ${file}`, from, 30000);
  assert.ok(fs.existsSync(path.join(s.home, file)), 'nothing was deleted');
  const out = s.out.slice(from).filter((m) => m.type === 'panel').map((m) => m.msg);
  return {
    recent: out.findLast((m) => m.kind === 'state')?.state.recent ?? [], heard: model.resultFor(marker).replaceAll(file, 'FILE'),
    card: out.find((m) => m.kind === 'chat_add' && m.item.role === 'action').item.action,
  };
}

try {
  for (const lang of ['en', 'pt-BR']) {
    const w = WORDS[lang], s = await sidecar({ settings: { allowActions: true, appLang: lang }, env: { JARVIS_LANG: lang } });
    await ready(s, model.baseUrl);
    s.send({ type: 'panel_open' });
    const said = (more, from = 'overlay') => (ask) => s.send({ type: 'answer', id: ask.id, text: null, ...more, from, nonce: ask.review.nonce });
    const click = await rm(s, said({ via: 'click' }));
    assert.deepEqual([click.recent[0].kind, click.recent[0].text, click.card.reason], ['no', w.recentNo, w.said], `${lang}: Don't clicked`);
    for (const from of ['overlay', 'dashboard']) {
      const esc = await rm(s, said({ via: 'esc' }, from));
      assert.deepEqual([esc.recent[0].kind, esc.recent[0].text, esc.card.reason], ['no', w.recentEsc, `${w.esc}.`], `${lang}: Esc, ${from}`);
      assert.deepEqual([esc.card.result, esc.card.approved], ['error', false]);
      assert.equal(esc.heard, click.heard, 'the AI is told the same as for any no');
      assert.match(esc.heard, /said no, so the command didn't run/);
    }
    // Esc with a yes in it is a typed yes: a no, as before.
    const odd = await rm(s, said({ text: 'yes', via: 'esc' }));
    assert.deepEqual([odd.recent[0].text, odd.card.reason], [w.recentNo, w.said], `${lang}: never a yes`);
    // "Approve" and "aprovo" answer a simple question (confirm-pt.test.mjs), never a card: written there, they are a no.
    for (const text of ['Approve', 'aprovo', 'aprovar']) {
      const typed = await rm(s, said({ text }));
      assert.deepEqual([typed.recent[0].text, typed.card.approved], [w.recentNo, false], `${lang}: "${text}" is no click`);
    }
    // Something that fails by itself right after a no is still a failure.
    const both = await rm(s, said({ via: 'esc' }), ['read_file', { path: '~/not-there.txt' }]);
    assert.match(both.recent[0].text, w.failed, lang);
    assert.deepEqual([both.recent[0].kind, both.recent[1].text], ['bad', w.recentEsc], lang);

    if (browser) { // Esc in the big window, on the real page
      const win = await bigWindow(browser, s, { lang });
      await win.page.click('#nav-chat');
      const t = await rm(s, async () => { await win.page.waitForSelector('#box-wait .wait-first'); await win.page.keyboard.press('Escape'); });
      assert.equal(t.recent[0].text, w.recentEsc, `${lang}: the big window's Esc`);
      await win.page.getByText(`${w.esc}.`).last().waitFor();
      // Refused with Esc or with a click: "Declined" in the conversation and in What just happened; not answered in time:
      // "No answer". Never a failure or its colour.
      const declined = async (page, reason, how) => {
        await page.waitForFunction((r) => [...document.querySelectorAll('.msg.act')].at(-1)?.innerText.includes(r), reason);
        const got = await page.evaluate(() => {
          const warn = getComputedStyle(document.body).getPropertyValue('--warn').trim(), probe = document.body.appendChild(document.createElement('i')); probe.style.color = warn;
          const color = getComputedStyle(probe).color; probe.remove();
          return [[...document.querySelectorAll('.msg.act')].at(-1), document.querySelector('.log-row')].map((n) => ({ text: n.innerText, badges: [...n.querySelectorAll('.badge, .log-res, .log-appr')].map((b) => b.textContent),
            warn: [n, ...n.querySelectorAll('*')].filter((e) => { const c = getComputedStyle(e); return c.color === color || c.borderInlineStartColor === color; }).length }));
        });
        for (const [i, g] of got.entries()) {
          assert.deepEqual([g.badges, g.warn], [[how === 'timeout' ? w.none : w.no], 0], `${lang}: ${how}, ${i ? 'What just happened' : 'the conversation'}`);
          assert.doesNotMatch(g.text, w.notThis);
        }
        if (process.env.BALU_SHOTS) { await page.mouse.move(0, 0); await page.screenshot({ path: path.join(process.env.BALU_SHOTS, `recusado-${how}-${lang.slice(0, 2)}.png`) }); }
      };
      await declined(win.page, `${w.esc}.`, 'esc');
      await rm(s, async (ask) => { await win.page.waitForSelector('#box-wait .wait-first'); s.send({ type: 'answer', id: ask.id, text: null, via: 'click', from: 'dashboard', nonce: ask.review.nonce }); });
      await declined(win.page, w.said, 'click');
      assert.deepEqual(win.errors, []);
      await win.close();
      const slow = await sidecar({ settings: { allowActions: true, appLang: lang }, env: { JARVIS_LANG: lang, JARVIS_REVIEW_MS: '1500' } });
      await ready(slow, model.baseUrl);
      const w2 = await bigWindow(browser, slow, { lang });
      await w2.page.click('#nav-chat');
      const gone = await rm(slow, () => {});
      assert.equal(gone.card.approved, false);
      assert.deepEqual([gone.recent[0].kind, gone.recent[0].text], ['late', w.recentLate], `${lang}: Recent, no answer`);
      assert.match(gone.card.reason, new RegExp(w.late), lang);
      await declined(w2.page, w.late, 'timeout');
      { // Recent on the compact panel's own page.
        const p = await panelWindow(browser, slow, { lang });
        await p.page.waitForSelector('.item .text');
        const line = await p.page.evaluate(() => {
          const danger = document.body.appendChild(document.createElement('i')); danger.style.color = 'var(--danger)';
          const red = getComputedStyle(danger).color, row = document.querySelector('.item:has(.mark)'), mark = row.querySelector('.mark'); danger.remove();
          return { text: row.querySelector('.text').textContent, sign: mark.getAttribute('aria-label'), red: getComputedStyle(row.querySelector('.text')).color === red || getComputedStyle(mark).backgroundColor === red };
        });
        assert.deepEqual(line, { text: w.recentLate, sign: w.none, red: false }, `${lang}: Recent on the panel, no answer`);
        if (process.env.BALU_SHOTS) await p.page.screenshot({ path: path.join(process.env.BALU_SHOTS, `sem-resposta-painel-${lang.slice(0, 2)}.png`) });
        assert.deepEqual(p.errors, []); await p.close();
      }
      // Something that really failed says so.
      await rm(slow, () => {}, ['read_file', { path: '~/not-there.txt' }]);
      await w2.page.waitForFunction(() => document.querySelector('.msg.act.is-error .badge.is-error') && document.querySelector('.log-res.is-error'));
      await w2.close(); slow.child.kill();
    }
    s.child.kill();
  }

  // ---------- the overlay: the key on the card, and the Esc caught in any app ----------
  for (const lang of browser ? ['en', 'pt-BR'] : []) {
    const page = await browser.newPage({ viewport: { width: 800, height: 520 }, reducedMotion: 'reduce' }), sent = [];
    await page.exposeFunction('__shell', (m) => { if (m.type === 'answer') sent.push(m); });
    await page.addInitScript((l) => { window.JARVIS_LANG = l; window.__TAURI__ = { core: { invoke: async (c, a) => { if (a?.msg) window.__shell(a.msg); return null; } } }; }, lang);
    await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
    await page.goto(new URL('../../../desktop.html', import.meta.url).href);
    await page.waitForFunction(() => window.__jarvisHost && window.BaluLive?.renderReview);
    await page.evaluate(() => window.__jarvisPtr(400, 260));
    await page.clock.pauseAt(new Date('2026-01-05T10:05:00'));
    const host = async (m) => { await page.evaluate((x) => window.__jarvisHost(x), m); await page.clock.runFor(100); };
    const card = (id) => host({ kind: 'ask', id, placeholder: 'x', choices: ['Allow', "Don't allow"], review: { id, nonce: `n-${id}`, kind: 'delete', action: 'Run', app: 'Terminal', target: 'a', text: 'rm a' } });
    const notice = () => page.evaluate(() => {
      const e = [...document.querySelectorAll('body > [role="status"]')].find((x) => /Esc/.test(x.textContent)), r = e?.getBoundingClientRect(), f = document.getElementById('balu-forgot').getBoundingClientRect();
      return !r?.width ? null : { text: e.textContent, inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, through: !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), clear: !f.width || r.bottom <= f.top };
    });
    const SHOWN = { text: WORDS[lang].esc, inside: true, through: true, clear: true };
    const WAYS = { 'the key on the card': () => page.keyboard.press('Escape'), 'Esc in any app': () => host({ kind: 'esc' }), 'Esc with a button of the card picked': async () => { await page.focus('#balu-review-card button'); await page.keyboard.press('Escape'); } };
    let n = 0;
    for (const [what, esc] of Object.entries(WAYS)) {
      await card(`c${++n}`); await esc(); await page.clock.runFor(100);
      assert.deepEqual(sent.pop(), { type: 'answer', id: `c${n}`, text: null, via: 'esc', nonce: `n-c${n}` }, `${lang}: ${what}`);
      assert.deepEqual(await notice(), SHOWN, `${lang}: ${what}`);
      await card(`c${++n}`); // the next one, straight away
      assert.equal(await notice(), null, `${lang}: gone when the next card shows`);
      await page.keyboard.press('n'); await page.clock.runFor(100);
      assert.deepEqual(sent.pop(), { type: 'answer', id: `c${n}`, text: null, nonce: `n-c${n}` }, 'N is a no, not an Esc');
      assert.equal(await notice(), null, 'and N says nothing');
    }
    // It goes by itself, and it never covers the Undo of a memory just forgotten.
    await host({ kind: 'forgot', items: [{ id: 'f1', text: 'Ana lives in Recife', at: 5 }] });
    await card('last'); await host({ kind: 'esc' });
    assert.deepEqual(await notice(), SHOWN, `${lang}: above Undo`);
    assert.ok(await page.locator('#balu-forgot button').isVisible(), 'Undo is still there');
    await page.clock.runFor(3000); assert.ok(await notice(), 'time to read it');
    await page.clock.runFor(2000); assert.equal(await notice(), null, 'then it goes');
    // A question that isn't a card says nothing.
    await host({ kind: 'ask', id: 'q', placeholder: 'Continue?', choices: ['Continue', 'Not now'] }); await host({ kind: 'esc' });
    assert.deepEqual(sent.pop(), { type: 'answer', id: 'q', text: null }); assert.equal(await notice(), null);
    await page.close();
  }
} finally {
  killAll(); model.close(); await browser?.close();
}
console.log('esc-declined tests: passed');
