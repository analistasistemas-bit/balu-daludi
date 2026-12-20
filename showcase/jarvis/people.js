// Character looks for the sidekick: Sarah, Adrian, Rita X, Ultren and GlayOS. Each is a hologram
// in the LED palette that fades out at the bottom like the JARVIS globe's projector, with a face that blinks,
// follows the cursor, talks with the real voice level and acts out moods. Hair moves with the body: Sarah's long
// hair sways, Adrian's quiff bounces, Rita's swept waves swing.
// 10-dither.js calls in here when the look is one of these, as it does jarvis.js. Pure drawing: it composes a
// small grid of levels, then writes it through the kit's put.
//
// The bodies are pixel art, one per size (default, small, cursor). Rows are the left half up to and including
// the centre column and are mirrored; a row as wide as the whole sprite is used as written (for what isn't
// symmetrical, like a side parting). Letters are levels of the LED palette, 0 darkest to 4 brightest:
//   h hair (1)  H hair shine (2)  s skin (3)  z skin shade (2)  c cloth (2)  C cloth shade (1)  k cloth light (3)
//   w white (4)  t/T hair that swings (1/2)  0-4 that level.  The face (eyes, brows, mouth) is drawn over it.
// over is drawn over the face (Rita's glasses): [row, column, levels, mirrored too]. mouths replaces the shared
// mouths for that size.
(() => {
  const R = window.Jarvis;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const LV = { h: 1, H: 2, s: 3, S: 4, z: 2, c: 2, C: 1, k: 3, w: 4, t: 1, T: 2, 0: 0, 1: 1, 2: 2, 3: 3, 4: 4 };
  const SWING = new Set(['t', 'T']);

  // eye: the viewer's-right eye's inner column (from the centre) and top row; mouth: its row; cy: the row of the
  // body point; fade: rows at the bottom that fade out.
  const ART = {
    sarah: {
      L: {
        w: 29, cy: 14, fade: 5, eye: [2, 12], mouth: 18, blush: [6, 16], earring: [9, 15], tail: [11, 27],
        // A side parting on her left: the fringe sweeps across and down over the other side.
        patch: [[7, 16, 'sss'], [8, 9, 'hhhhhh'], [8, 15, 'ssss'], [9, 8, 'hhhhh'], [10, 8, 'hhh'], [26, 14, '4']],
        rows: [
          '..........hhhhh', '........hhHHHHH', '......hhHHHhhhh', '.....hhHhhhhhhh', '....hhhhhhhhhhh', '....hhhhhhhhhhh',
          '...hhhhhhhhhhhh', '...hhhhhhhhhhhh', '...hhhhhhhhhsss', '...hhhhhhhsssss', '...hhhhhsssssss', '..thhhhssssssss',
          '..thhhsssssssss', '..thhhsssssssss', '..thhhsssssssss', '..thhhhssssssss', '..tthhhssssssss', '..tthhhhsssssss',
          '..tthhhh.ssssss', '..tthhhh...ssss', '..tthhhh.....ss', '..tthhhh.....zs', '..tthhhh.....zs', '..tthhhhcccccss',
          '..tthhhcccccccs', '.tthhhccccccccc', '.tthhcccccccccc', 'cthhccccccccccc', 'ccccccccccccccc', 'ccccccccccccccc',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [2, 8], mouth: 11, tail: [7, 16],
        patch: [[5, 5, 'hhhh'], [6, 5, 'hh'], [5, 10, 'ss']],
        rows: ['.....hhhh', '...hhHHHH', '..hhHhhhh', '.hhhhhhhh', '.hhhhhhhh', '.hhhhhhss', '.hhhsssss', 'thhssssss', 'thhssssss', 'thhssssss', 'thhhsssss', 'thhh.ssss', 'thhh...ss', 'thhh...zs', 'thhhcccss', 'thccccccc', 'ccccccccc'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [1, 3], mouth: 5, tail: [3, 8],
        patch: [[2, 4, 'h'], [2, 6, 'ss']],
        rows: ['..hhhh', '.hhhhh', 'hhhhss', 'hhssss', 'hhssss', 'thssss', 'th.sss', 'th..zs', 'tccccs'],
      },
    },
    adrian: {
      L: {
        w: 29, cy: 14, fade: 5, eye: [2, 12], mouth: 19,
        // The quiff, swept up and over to his right; a moustache.
        patch: [[0, 9, 'hhhhhhhh'], [1, 8, 'hhHHH'], [2, 9, 'HH'], [18, 13, 'hhh']],
        rows: [
          '...............', '..........hhhhh', '........hhhHHHH', '.......hhhhhhhh', '......hhhhhhhhh', '......hhhhhhhhh',
          '......hhhhhhhhh', '......hhhhsssss', '......hhsssssss', '......hssssssss', '.....zsssssssss', '....zzsssssssss',
          '....zzsssssssss', '....zzsssssssss', '.....zsssssssss', '......sssssssss', '......hssssssss', '......hhsssssss',
          '......hhhssssss', '.......hhhsssss', '........hhhhhhh', '..........hhhhh', '............zss', '............zss',
          '......CCCCCCcck', '....CCCCCCCCCck', '...CCCCCCCCCCck', '..CCCCCCCCCCCck', '.CCCCCCCCCCCCck', 'CCCCCCCCCCCCCck',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [2, 8], mouth: 11,
        patch: [[0, 5, 'hhhh'], [1, 4, 'hhH'], [10, 7, 'hhh']],
        rows: ['.........', '....hhhHH', '...hhhhhh', '..hhhhhhh', '..hhhhhhh', '..hhsssss', '..hssssss', '.zsssssss', '.zsssssss', '..sssssss', '..hssssss', '..hhsssss', '...hhhhhh', '.....hhhh', '.......zs', '..CCCCcck', 'CCCCCCcck'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [1, 3], mouth: 5,
        patch: [[0, 2, 'hh']],
        rows: ['...hhh', '..hhHH', '.hhhhh', '.hssss', 'zsssss', '.sssss', '.hhsss', '..hhhh', '..CCck'],
      },
    },
    // Rita X: long waves swept over her right shoulder, bright cat-eye glasses, a drop earring on the bare side, a
    // beauty mark, a narrow jaw and fuller lips; a blazer over an open blouse.
    rita: {
      L: {
        w: 29, cy: 14, fade: 5, eye: [2, 12], mouth: 18, blush: [6, 16], tail: [11, 29],
        patch: [[15, 5, 'w'], [16, 5, 'w'], [17, 20, '0']],
        over: [[11, 6, '4444444', true], [10, 5, '4', true], [12, 6, '4', true], [12, 13, '4', true], [12, 14, '4']],
        mouths: {
          closed: ['.1.1.', '00000', '.111.'], talk1: ['.111.', '.000.', '.111.'], talk2: ['.111.', '00000', '01110', '00000', '.111.'],
          shout: ['.111.', '00000', '01110', '01110', '00000'], o: ['.1.', '0.0', '.0.'], frown: ['.111.', '00000', '0...0'],
          grin: ['1.....1', '0000000', '0444440', '.00000.'], flat: ['.111.', '00000'],
        },
        rows: [
          '.............................', '...........hhhhhhh...........', '.........hhhHHHHHhhh.........', '.......hhhHhhhhhhhhhhh.......', '......hhhhhhhhhhhhhhhhhh.....', '.....hhhhhhhhhhhhhhhhhhhh....',
          '.....hhhhhhhhhhhhhhhhhhhhh...', '....hhhhhhhhhhhhhhhhhhhhhh...', '....hhhhhhhhhhhhhhhhhhhhhhh..', '....hhhhhhhhhhhhhhhhhhhhhhh..', '....hhhhssssssssshhhhhhhhhhh.', '....hhhsssssssssssshhhhhhhhht',
          '....hhssssssssssssssssshhhhtt', '....hsssssssssssssssssshhhhtt', '.....sssssssssssssssssshhhhtt', '......ssssssssssssssssshhhTtt', '......ssssssssssssssssshhhTtt', '.......sssssssssssssss.hhTtt.',
          '........sssssssssssss..hhTtt.', '.........sssssssssss..hhhTtt.', '..........sssssssss..hhhhTtt.', '............sssss...hhhhhTtt.', '.............zsz...hhhhhTtt..', '.............zsz..hhhhhTtt...',
          '......CCCCkwzssswkhhhhTtt....', '....CCCCCCkwsssswkhhhTtt.....', '..CCCCCCCCCkwssswkCChTttCC...', '.CCCCCCCCCCkwszswkCCCtttCCCC.', 'CCCCCCCCCCCkwwzwwkCCCCttCCCCC', 'CCCCCCCCCCCCkwwwkCCCCCCCCCCCC',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [2, 8], mouth: 11, blush: [4, 10], tail: [7, 16],
        over: [[7, 4, '4444', true], [7, 8, '4'], [6, 3, '4', true], [8, 4, '4', true]],
        rows: ['.................', '......hhhhh......', '....hhhHHHhhh....', '...hhhhhhhhhhh...', '...hhhhhhhhhhhh..', '..hhhhhhhhhhhhhh.', '..hhhssssshhhhhh.', '..hssssssssssshht', '..hssssssssssshtt', '..sssssssssssshtt', '..w.ssssssssshTt.', '....sssssssss.hTt', '.....sssssss.hhTt', '.......zsz..hhTt.', '....CCkwswkhhTt..', '..CCCCCkwkCCTtCC.', 'CCCCCCCkwkCCCtCCC'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [1, 3], mouth: 5, tail: [3, 8],
        over: [[2, 3, '44', true], [2, 5, '4']],
        rows: ['...hhhhh...', '..hhhhhhhh.', '.hhhssshhhh', '.hssssssshT', '.sssssssshT', '..ssssssshT', '...ssssshTt', '....zszhTt.', '..CCkwkCtCC'],
      },
    },
    // Ultren: a chrome war machine, front on. A segmented skull with a crest down the middle, an angry brow
    // over deep sockets with glowing slit eyes, hooks sweeping down from the temples, a long narrow jaw, a cabled neck
    // and heavy armoured shoulders.
    ultren: {
      L: {
        w: 29, cy: 14, fade: 5, eye: [2, 9], mouth: 17,
        mouths: {
          closed: ['00000'], talk1: ['00000', '03330', '.000.'], talk2: ['00000', '03430', '03430', '.000.'],
          shout: ['0000000', '0344430', '0344430', '.00000.'], o: ['.000.', '03330', '.000.'], frown: ['.000.', '0...0'],
          grin: ['0.....0', '.00000.', '..333..'], flat: ['00000'],
        },
        rows: [
          '...........zssS', '.........zsshzS', '........zsshszS', '.......zsshsszS', '.......zshssszS', '.....h.zhsssszS',
          '....zh.zssssszS', '....zh.z00ssszS', '....zh.z00000zS', '....z..z00000zS', '....z..zs0000zs', '....z..zss000zs',
          '....z..zsSsszss', '....z...zhhzsss', '....z....zhzsss', '.....z...zhzsss', '.....z....zzsss', '......z...zssss',
          '.......z...zsss', '........z...zss', '.............zs', '............hsh', '.........CCchsh', '.....kkkCCcchsh',
          '...kccckCCcchsh', '..kcccckCCcchsh', '.kccccckCCccchk', 'kccccckCCcccchk', 'cccccckCCcccchk', 'cccccckCCcccchk',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [2, 5], mouth: 11,
        mouths: { closed: ['000'], talk1: ['000', '030'], talk2: ['000', '343', '000'], shout: ['000', '343', '343', '000'], o: ['0'], frown: ['.0.', '0.0'], grin: ['0.0', '030'], flat: ['000'] },
        rows: ['......zsS', '....zshzS', '...zshszS', '...zhsszS', '.h.zssszS', '.z.z00szS', '.z.z000zs', '.z.zs00zs', '.z.zsszss', '..z.zhzss', '...z.zhss', '.....zsss', '.......zs', '......hsh', '..kkCchsh', 'kcckCCchk', 'kcckCCcck'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [2, 3], mouth: 6,
        mouths: { closed: ['000'], talk1: ['030'], talk2: ['333'], shout: ['333'], o: ['0'], frown: ['0'], grin: ['000'], flat: ['000'] },
        rows: ['...zsS', '.zshzS', '.zsszS', '.z00zS', '.zsszs', '..zsss', '...zss', '....hs', '.kCChs'],
      },
    },
    // GlayOS: her front view, a tall white pill of a head with a dark visor slot and one glowing eye, grey flaps at its
    // sides, hanging from a dark cabled neck. No mouth: the eye does the talking.
    glayos: {
      L: {
        w: 29, cy: 14, fade: 3, eye: [0, 12], mouth: null, oneEye: true,
        patch: [[18, 14, '3']],
        rows: [
          '............hHhHh..h.........', '............hHhHh..h.........', '............hHhHh.h..........', '............hHhHh.h..........', '...........zhhhhhz...........', '..........zsSSS',
          '........zssSSSS', '....zz.zsssssss', '....zz.zsssssss', '....zz.zsssss11', '....z..zssss100', '.......zssss100',
          '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100',
          '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100', '.......zssss100',
          '.......zsssss11', '.......zsssssss', '.......zsssssss', '........zssssss', '.........zzssss', '...........zzzz',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [0, 6], mouth: null, oneEye: true,
        rows: ['......hhH', '......hhH', '......zhz', '.....zsSS', '.z.zsssss', 'zz.zsss11', 'z..zsss10', '...zsss10', '...zsss10', '...zsss10', '...zsss10', '...zsss10', '...zsss11', '...zsssss', '....zzsss', '......zzz', '.........'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [0, 4], mouth: null, oneEye: true,
        rows: ['....Hh', '...zzz', '..zsSS', '..zs11', '..zs10', '..zs10', '..zs11', '..zsss', '...zzz'],
      },
    },
    // Ken Kai, who made Roamies (not a look; no page shows him since the About page went): a textured dark fringe over faded sides,
    // and a hoodie with its drawstrings.
    ken: {
      L: {
        w: 29, cy: 14, fade: 5, eye: [2, 12], mouth: 18,
        patch: [[0, 10, 'hh.h'], [0, 16, 'h.hh'], [1, 9, 'hhhHhhh'], [7, 15, 'shh'], [8, 16, 'h']],
        rows: [
          '...............', '.........hhhhhh', '.......hhhhhhhh', '......hhhhHHhhh', '.....hhhhhhhhhh', '.....Hhhhhhhhhh',
          '.....HHhhhhhhhh', '.....HHhshhshhh', '.....HHssshssss', '.....Hsssssssss', '.....zsssssssss', '....zzsssssssss',
          '....zzsssssssss', '....zzsssssssss', '.....zsssssssss', '......sssssssss', '......sssssssss', '.......ssssssss',
          '.......ssssssss', '........sssssss', '..........sssss', '............sss', '............zss', '............zss',
          '........cccccCz', '.....CCCCCcccCc', '...CCCCCCCCCwCC', '..CCCCCCCCCCwCC', '.CCCCCCCCCCCwCC', 'CCCCCCCCCCCCkCC',
        ],
      },
      S: {
        w: 17, cy: 8, fade: 3, eye: [2, 8], mouth: 11,
        patch: [[0, 5, 'h.h'], [0, 10, 'h'], [4, 9, 'sh']],
        rows: ['.........', '....hhhhh', '...hhhHhh', '..Hhhhhhh', '..Hhhshhs', '..Hssssss', '..sssssss', '.zsssssss', '.zsssssss', '..sssssss', '..sssssss', '...ssssss', '....sssss', '......sss', '.......zs', '...CCcccz', 'CCCCCCCwC'],
      },
      X: {
        w: 11, cy: 4, fade: 1, eye: [1, 3], mouth: 5,
        patch: [[0, 3, 'h.hh']],
        rows: ['......', '.hhhhh', '.Hhshh', '.sssss', 'zsssss', '.sssss', '..ssss', '...zss', '..CCwC'],
      },
    },
  };
  // Mirror the half rows once. w is the whole width (odd, so there's a centre column).
  for (const who in ART) for (const sz in ART[who]) {
    const a = ART[who][sz], half = (a.w + 1) / 2;
    a.rows = a.rows.map((r) => (r.length === a.w ? r : r.length === half ? r + [...r.slice(0, -1)].reverse().join('') : (console.warn(`people.js: ${who} ${sz} row "${r}" is ${r.length} wide, not ${half} or ${a.w}`), r)));
    a.cx = half - 1;
    for (const [j, i, str] of a.patch ?? []) a.rows[j] = a.rows[j].slice(0, i) + str + a.rows[j].slice(i + str.length);
  }

  // Eyes, drawn for the viewer's-right eye and mirrored for the left. Each: open, wide, shut, happy, dizzy, sleepy.
  const EYES = {
    sarah: {
      L: { open: ['.000.', '04100', '.111.'], wide: ['.000.', '04100', '01100', '.000.'], shut: ['.....', '.....', '0000.'], happy: ['.....', '.000.', '0...0'], dizzy: ['0.0', '.0.', '0.0'], sleepy: ['.....', '.....', '.000.'] },
      S: { open: ['00', '40'], wide: ['00', '40', '00'], shut: ['..', '00'], happy: ['.0.', '0.0'], dizzy: ['0.0', '.0.'], sleepy: ['..', '00'] },
      X: { open: ['0', '0'], wide: ['0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
    },
    rita: {
      L: { open: ['.22200', '00000.', '04110.', '01110.', '.222..'], wide: ['.22200', '00000.', '04110.', '01110.', '01110.', '.222..'], shut: ['......', '......', '....00', '00000.', '.0.0..'], happy: ['......', '......', '.000.0', '0...0.'], dizzy: ['0...0', '.0.0.', '..0..', '.0.0.', '0...0'], sleepy: ['......', '......', '......', '00000.', '....00'] },
      S: { open: ['00', '40'], wide: ['00', '40', '00'], shut: ['..', '00'], happy: ['.0.', '0.0'], dizzy: ['0.0', '.0.'], sleepy: ['..', '00'] },
      X: { open: ['0', '0'], wide: ['0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
    },
    // Glowing slits in deep sockets, angled down to the middle.
    ultren: {
      L: { open: ['...44', '.4444', '4443.'], wide: ['..344', '44444', '44444', '.443.'], shut: ['...33', '333..'], happy: ['.....', '34444'], dizzy: ['3.3', '.4.', '3.3'], sleepy: ['.....', '33333'] },
      S: { open: ['.4', '44'], wide: ['44', '44'], shut: ['..', '33'], happy: ['..', '44'], dizzy: ['3.', '.3'], sleepy: ['..', '33'] },
      X: { open: ['4'], wide: ['4'], shut: ['3'], happy: ['4'], dizzy: ['4'], sleepy: ['3'] },
    },
    // One round eye, given as its right half from the centre column: a bright core in a glowing ring. It narrows
    // when angry and dims when sad, having no brows.
    glayos: {
      L: { open: ['44', '44', '44'], wide: ['43', '44', '44', '44', '43'], shut: ['..', '..', '33'], happy: ['..', '3.', '.3'], dizzy: ['3.', '.3', '3.'], sleepy: ['..', '..', '22'], angry: ['..', '44', '..'], sad: ['..', '..', '33', '22'] },
      S: { open: ['3', '4', '3'], wide: ['4', '4', '4', '4'], shut: ['.', '3'], happy: ['.', '4'], dizzy: ['3', '4'], sleepy: ['.', '.', '2'], angry: ['.', '4'], sad: ['.', '.', '3'] },
      X: { open: ['4'], wide: ['4'], shut: ['2'], happy: ['4'], dizzy: ['4'], sleepy: ['2'], angry: ['4'], sad: ['2'] },
    },
    ken: {
      L: { open: ['000', '040'], wide: ['000', '040', '000'], shut: ['...', '000'], happy: ['.0.', '0.0'], dizzy: ['0.0', '.0.', '0.0'], sleepy: ['...', '000'] },
      S: { open: ['0', '0'], wide: ['0', '0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
      X: { open: ['0', '0'], wide: ['0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
    },
    adrian: {
      L: { open: ['000', '040'], wide: ['000', '040', '000'], shut: ['...', '000'], happy: ['.0.', '0.0'], dizzy: ['0.0', '.0.', '0.0'], sleepy: ['...', '000'] },
      S: { open: ['0', '0'], wide: ['0', '0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
      X: { open: ['0', '0'], wide: ['0', '0'], shut: ['.', '0'], happy: ['0'], dizzy: ['0'], sleepy: ['.', '0'] },
    },
  };
  // Mouths, centred: closed (a small smile), talk1, talk2 (open wider), shout, o, frown, grin, flat.
  const MOUTHS = {
    L: { closed: ['0..0', '.00.'], talk1: ['.00.', '.00.'], talk2: ['.00.', '0110', '0110', '.00.'], shout: ['.00.', '0110', '0110', '0110', '.00.'], o: ['.0.', '0.0', '.0.'], frown: ['.00.', '0..0'], grin: ['000000', '044440', '.0000.'], flat: ['000'] },
    S: { closed: ['0'], talk1: ['0', '0'], talk2: ['.0.', '000', '.0.'], shout: ['.0.', '000', '000', '.0.'], o: ['0'], frown: ['.0.', '0.0'], grin: ['0.0', '.0.'], flat: ['000'] },
    X: { closed: ['0'], talk1: ['0'], talk2: ['00'], shout: ['00'], o: ['0'], frown: ['0'], grin: ['00'], flat: ['0'] },
  };

  // A grid of levels around the figure. -1 is empty; fig marks the figure itself (outlined).
  const grid = (x0, y0, w, h) => ({ x0, y0, w, h, lv: new Int8Array(w * h).fill(-1), fig: new Uint8Array(w * h) });
  const at = (G, gx, gy) => { const x = gx - G.x0, y = gy - G.y0; return x < 0 || y < 0 || x >= G.w || y >= G.h ? -1 : y * G.w + x; };
  const set = (G, gx, gy, l, fig = 0) => { const i = at(G, gx, gy); if (i >= 0) { G.lv[i] = l; if (fig) G.fig[i] = 1; } };
  const get = (G, gx, gy) => { const i = at(G, gx, gy); return i < 0 ? -1 : G.lv[i]; };
  // Stamps rows of '0'-'4' ('.' leaves the cell) with their top-left at (gx, gy), or mirrored with their top-right there.
  const stamp = (G, rows, gx, gy, mirror = false) => rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') set(G, mirror ? gx - i : gx + i, gy + j, +row[i]);
  });
  // Dark cells all round the figure: anything empty next to a figure cell (not along the faded bottom).
  function outline(G, ok) {
    const out = [];
    for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) {
      const i = y * G.w + x;
      if (G.lv[i] >= 0) continue;
      const n = (dx, dy) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < G.w && yy < G.h && G.fig[yy * G.w + xx]; };
      if ((n(1, 0) || n(-1, 0) || n(0, 1) || n(0, -1)) && ok(G.y0 + y)) out.push(i);
    }
    for (const i of out) G.lv[i] = 0;
  }
  const flush = (k, G) => { for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) { const l = G.lv[y * G.w + x]; if (l >= 0) k.put(G.x0 + x, G.y0 + y, l); } };
  const spring = (st, want, k, c) => {
    const s = (st.swing ??= { x: 0, v: 0 }), dt = Math.min(0.05, st.dt ?? 0.016);
    s.v += ((want - s.x) * k - s.v * c) * dt; s.x += s.v * dt;
    return s.x;
  };

  const person = (who) => ({
    // Talking: the real voice when it's playing, else a made-up level while it talks.
    level(st) {
      if (st.mode === 'talk' && st.voice != null) return clamp(st.voice * 1.4, 0, 1);
      if (st.mode === 'talk') return clamp(0.5 + 0.5 * Math.sin(st.t * 13) * Math.abs(Math.sin(st.t * 3.1 + 1)), 0, 1);
      return 0;
    },
    // The body: cx, cy (cells) the body point, rad its radius in cells. k: { put, L, th }.
    body(k, cx, cy, rad, st) { flush(k, this.draw(k, Math.round(cx), Math.round(cy), st, rad >= 9 ? 'L' : 'S')); },
    // Pointer form: a pixel arrow tip at the hotspot (hx, hy), the head beside it.
    cursor(k, cx, cy, hx, hy, st) {
      const G = this.draw(k, cx + 2, cy + 2, st, 'X');
      const ARROW = ['4', '44', '444', '4444', '44', '.4'];
      ARROW.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') set(G, hx + i, hy + j, 4, 1); });
      outline(G, () => true);
      flush(k, G);
    },

    draw(k, cx, cy, st, size) {
      const a = ART[who][size], t = st.t, lvl = this.level(st), A = st.act;
      // Body motion: a shake when upset, a droop asleep (the hop on hype is the kit's: by already has it, and a second
      // hop of our own at another rate made it stutter). Talking moves only the mouth, so the head and the speech
      // bubble beside it hold still while it speaks.
      const shake = A === 'upset' && st.actA % 0.9 < 0.32 ? Math.round(Math.sin(t * 48)) : 0;
      const droop = st.sleepy > 0.5 ? 1 : 0;
      const x0 = cx - a.cx + shake, y0 = cy - a.cy + droop;
      const G = grid(x0 - 3, y0 - 4, a.w + 6, a.rows.length + 8);
      // Swinging hair: against the way it moves, a little sway at rest, a toss on hype.
      const swing = spring(st, clamp(-(st.vx ?? 0) / 260, -2.5, 2.5) + Math.sin(t * 1.6) * 0.35 + (A === 'hype' ? Math.sin(st.actA * 6.5) * 1.2 : 0), 30, 6);
      const [tTop, tEnd] = a.tail ?? [0, 1];
      const fadeAt = a.rows.length - a.fade;
      a.rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const ch = row[i];
          if (ch === '.' || ch === ' ') continue;
          // The bottom rows dissolve, more each row, like a projection fading out.
          if (j >= fadeAt && (j - fadeAt + 1) / (a.fade + 1) > (size === 'L' ? k.th(x0 + i, y0 + j) : ((i + j) & 1 ? 0.3 : 0.65))) continue;
          let dx = 0;
          if (SWING.has(ch)) { const u = clamp((j - tTop) / (tEnd - tTop), 0, 1); dx = Math.round(swing * u * u); }
          set(G, x0 + i + dx, y0 + j, LV[ch], 1);
        }
      });
      const c = { G, a, x: x0 + a.cx, y: y0, st, t, size, lvl };
      this.face(c);
      this.extra(c);
      outline(G, (gy) => gy < y0 + fadeAt);
      return G;
    },

    face(c) {
      const { G, a, x, y, st, size, lvl } = c;
      const lx = Math.round(clamp(st.look[0], -1, 1) * (size === 'L' ? 1.2 : 0.6)), ly = Math.round(clamp(st.look[1], -1, 1) * (size === 'L' ? 0.8 : 0.4));
      // With no mouth, the eye talks: it opens wide on the loud parts of the voice.
      const talks = a.mouth == null && st.mode === 'talk' && lvl > 0.45;
      const state = st.dizzy > 0.5 ? 'dizzy' : st.sleepy > 0.5 ? 'sleepy' : st.happy > 0.5 ? 'happy' : st.open < 0.35 && !talks ? 'shut' : st.wide > 0.5 || talks ? 'wide' : 'open';
      // With no brows (the one-eyed head), the eye itself narrows when angry and dims when sad.
      const E = (state === 'open' && a.oneEye && EYES[who][size][st.brow]) || EYES[who][size][state];
      const ex = a.eye[0], ey = y + a.eye[1] + ly - (state === 'wide' ? 1 : 0);
      stamp(G, E, x + ex + lx, ey);
      stamp(G, E, x - ex + lx, ey, true);
      // Brows (where no hair covers them), from the agent's pose or the act.
      const brow = st.brow;
      if (size !== 'X' && !a.oneEye && (brow || who === 'adrian' || who === 'ken')) {
        const by = ey - (size === 'L' ? 2 : 1) - (brow === 'raised' ? 1 : 0), bw = size === 'L' ? 4 : 2;
        for (const s of [1, -1]) for (let i = 0; i < bw; i++) {
          const bx = x + s * (ex + i) + lx;
          const yy = by + ((brow === 'angry' || brow === 'determined') && i === 0 ? 1 : brow === 'sad' && i === bw - 1 ? 1 : 0);
          if (get(G, bx, yy) < 2) continue;
          set(G, bx, yy, who === 'adrian' || who === 'ken' ? 1 : 2 - (brow ? 1 : 0));
        }
      }
      // Blush: when happy (Sarah).
      if (a.blush && st.happy > 0.5) for (const s of [1, -1]) {
        const bx = x + s * a.blush[0] + lx, by = y + a.blush[1] + ly;
        if (size === 'L') { set(G, bx, by, 2); set(G, bx - s, by, 2); } else set(G, bx, by, 2);
      }
      // No mouth (the one-eyed head): nothing more to draw; its eye opens wide on the loud parts instead (see eyeState).
      if (a.mouth == null) return;
      // Mouth: from the voice while it talks, else the pose or act.
      let mouth = st.mouth;
      // Between words, the voice's feeling shows (a frown when it's sad, an o when surprised…).
      if (st.mode === 'talk') mouth = lvl > 0.62 ? 'talk2' : lvl > 0.22 ? 'talk1' : st.rest && MOUTHS[size][st.rest] ? st.rest : 'closed';
      if (!mouth || !MOUTHS[size][mouth]) mouth = st.happy > 0.5 ? 'grin' : 'closed';
      if (st.sleepy > 0.5) mouth = size === 'L' ? 'o' : 'flat';
      const M = a.mouths?.[mouth] ?? MOUTHS[size][mouth];
      stamp(G, M, x + lx - Math.floor((M[0].length - 1) / 2), y + a.mouth + Math.max(0, ly));
    },

    extra(c) {
      const { G, a, x, y, st, t, size } = c;
      for (const [j, i, str, both] of a.over ?? []) for (let n = 0; n < str.length; n++) {
        set(G, x - a.cx + i + n, y + j, +str[n]);
        if (both) set(G, x + a.cx - i - n, y + j, +str[n]);
      }
      // Adrian's beard: a dark band round the jaw under the mouth, drawn after the mouth so the mouth stays clear.
      // Sarah's stud earring, on the side her hair's tucked.
      if (a.earring) { set(G, x + a.earring[0], y + a.earring[1], 4); }
      // Asleep: a small z rising beside the head.
      if (st.sleepy > 0.5 && size !== 'X') {
        const zx = x + (size === 'L' ? 12 : 7), zy = y + (size === 'L' ? 2 : 0) - (Math.floor(t * 1.5) % 2);
        stamp(G, size === 'L' ? ['444', '..4', '.4.', '4..', '444'] : ['44', '.4', '44'], zx, zy);
      }
    },
  });

  R.people = { sarah: person('sarah'), adrian: person('adrian'), rita: person('rita'), ultren: person('ultren'), glayos: person('glayos'), ken: person('ken') };

  // ---------------------------------------------------------------- mascots
  // Balu and his friends: Hexa, Anel, Bit, Tuba, Mangue, Órbita and Holo. Drawn from shapes in a unit space (x right,
  // y down, the body about -1..1, the same units as the kit's hand poses) onto the LED grid, so every size gets the
  // same figure at its own resolution. Each one shows what it's doing:
  //   listening: sound arcs beside it, wide eyes     speaking: the mouth opens with the voice
  //   thinking:  eyes up, three dots ticking above   paused (idle, asleep): dimmed, eyes shut, a z rising
  // Balu keeps the look id 'jarvis' (saved settings and the default). pal: a palette of its own (Holo's cyan);
  // hands: it draws its own arms, so the kit's floating mitts stay off.
  const TAU = Math.PI * 2;
  const lerp = (a, b, u) => a + (b - a) * u;
  const rrect = (X, Y, x0, y0, x1, y1, r) => {
    const qx = Math.max(x0 + r - X, 0, X - (x1 - r)), qy = Math.max(y0 + r - Y, 0, Y - (y1 - r));
    return qx * qx + qy * qy <= r * r;
  };
  const inTri = (X, Y, ax, ay, bx, by, cx, cy) => {
    const d1 = (X - bx) * (ay - by) - (ax - bx) * (Y - by), d2 = (X - cx) * (by - cy) - (bx - cx) * (Y - cy), d3 = (X - ax) * (cy - ay) - (cx - ax) * (Y - ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const talkLevel = (st) => {
    if (st.mode === 'talk' && st.voice != null) return clamp(st.voice * 1.4, 0, 1);
    if (st.mode === 'talk') return clamp(0.5 + 0.5 * Math.sin(st.t * 13) * Math.abs(Math.sin(st.t * 3.1 + 1)), 0, 1);
    return 0;
  };

  // Drawing in unit space onto a grid G centred on (cx, cy) cells, s cells to the unit. Levels are the palette's
  // (0 darkest .. 4 brightest); fill takes a brightness 0..1 per cell and dithers it (0 or less: dark ink).
  function painter(k, G, cx, cy, s, size) {
    const L = k.L, px = 1 / s;
    const gxOf = (x) => Math.round(cx + x * s), gyOf = (y) => Math.round(cy + y * s);
    const p = {
      px, s, size, G, L,
      gx: gxOf, gy: gyOf,
      at: (x, y) => get(G, gxOf(x), gyOf(y)),
      fill(x0, y0, x1, y1, f, fig = 1) {
        for (let gy = gyOf(y0) - 1; gy <= gyOf(y1) + 1; gy++) for (let gx = gxOf(x0) - 1; gx <= gxOf(x1) + 1; gx++) {
          const v = f((gx - cx) / s, (gy - cy) / s, gx, gy);
          if (v == null) continue;
          set(G, gx, gy, v <= 0 ? 0 : clamp(Math.floor(v * L + k.th(gx, gy)), 1, L), fig);
        }
      },
      // An ellipse of one level, never less than one cell.
      ell(x, y, rx, ry, l, fig = 0) {
        rx = Math.max(rx, px * 0.55); ry = Math.max(ry, px * 0.55);
        let any = false;
        for (let gy = gyOf(y - ry) - 1; gy <= gyOf(y + ry) + 1; gy++) for (let gx = gxOf(x - rx) - 1; gx <= gxOf(x + rx) + 1; gx++) {
          const dx = ((gx - cx) / s - x) / rx, dy = ((gy - cy) / s - y) / ry;
          if (dx * dx + dy * dy <= 1) { set(G, gx, gy, l, fig); any = true; }
        }
        if (!any) set(G, gxOf(x), gyOf(y), l, fig);
      },
      dot(x, y, l, fig = 0) { set(G, gxOf(x), gyOf(y), l, fig); },
      // A line w thick (unit radius; thinner than a cell is one cell).
      line(x0, y0, x1, y1, l, w = 0, fig = 0) {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * s * 1.6));
        for (let i = 0; i <= n; i++) {
          const u = i / n, x = lerp(x0, x1, u), y = lerp(y0, y1, u);
          if (w > px * 0.75) p.ell(x, y, w, w, l, fig); else p.dot(x, y, l, fig);
        }
      },
      // An elliptical arc from angle a0 to a1 (radians, y down), turned by rot. empty: only on empty cells;
      // keep(a): which angles to draw.
      arc(x, y, rx, ry, a0, a1, l, { fig = 0, rot = 0, empty = false, keep = null } = {}) {
        const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry) * s * 1.8));
        const cr = Math.cos(rot), sr = Math.sin(rot);
        for (let i = 0; i <= n; i++) {
          const a = lerp(a0, a1, i / n);
          if (keep && !keep(a)) continue;
          const ux = Math.cos(a) * rx, uy = Math.sin(a) * ry;
          const gx = gxOf(x + ux * cr - uy * sr), gy = gyOf(y + ux * sr + uy * cr);
          if (empty && get(G, gx, gy) >= 0) continue;
          set(G, gx, gy, l, fig);
        }
      },
    };
    return p;
  }

  // The face: eyes and a mouth from the state. f: { ex, ey, er, eye: 'dark' (dark eyes with a glint, on a lit body)
  // | 'white' (white eyes, dark pupils) | 'lit' (glowing eyes on a dark face), my, mw, lit (a glowing mouth) }.
  function face(p, c, f) {
    const { st, lvl } = c, big = p.size === 'L', px = p.px;
    const ink = f.eye === 'lit' ? 4 : 0;
    const look = c.think ? [0.45, -0.7] : [clamp(st.look?.[0] ?? 0, -1, 1), clamp(st.look?.[1] ?? 0, -1, 1)];
    const lx = look[0] * f.er * 0.55, ly = look[1] * f.er * 0.45;
    const eye = c.paused ? 'sleep' : st.dizzy > 0.5 ? 'dizzy' : st.happy > 0.5 ? 'happy' : (st.open ?? 1) < 0.35 ? 'shut'
      : st.wide > 0.5 || c.listen ? 'wide' : 'open';
    const er = f.er * (eye === 'wide' ? 1.22 : 1);
    if (f.eye !== 'none') for (const sx of [-1, 1]) {
      const x = sx * f.ex, y = f.ey;
      if (eye === 'sleep' || eye === 'shut') {
        // Shut: a lid line (asleep, it sags into a curve).
        if (eye === 'sleep' && big) p.arc(x, y - er * 0.5, er, er * 0.8, 0.35, Math.PI - 0.35, ink);
        else p.line(x - er, y, x + er, y, ink);
        continue;
      }
      if (eye === 'happy') { p.arc(x, y + er * 0.45, er, er, Math.PI + 0.25, TAU - 0.25, ink); if (!big) p.dot(x, y, ink); continue; }
      if (eye === 'dizzy') { p.line(x - er * 0.8, y - er * 0.8, x + er * 0.8, y + er * 0.8, ink); p.line(x - er * 0.8, y + er * 0.8, x + er * 0.8, y - er * 0.8, ink); continue; }
      if (f.eye === 'white') {
        if (big && f.rim) p.ell(x, y, er + px, er * 1.12 + px, 0);
        p.ell(x, y, er, er * 1.12, 4);
        p.ell(x + lx * 1.3, y + ly * 1.3, er * (big ? 0.48 : 0.3), er * (big ? 0.55 : 0.3), 0);
      } else if (f.eye === 'lit') {
        p.ell(x + lx, y + ly, er * 0.78, er * 1.1, 4);
      } else {
        p.ell(x + lx, y + ly, er, er * 1.1, 0);
        if (big) p.dot(x + lx + er * 0.4, y + ly - er * 0.45, 4);
      }
    }
    // Brows, from the agent's pose or the act (only where they read: the bigger sizes).
    if (big && st.brow && f.brows !== false && f.eye !== 'none') for (const sx of [-1, 1]) {
      const x = sx * f.ex, y = f.ey - er * 1.55, w = er * 1.05;
      const tilt = st.brow === 'angry' || st.brow === 'determined' ? 1 : st.brow === 'sad' ? -1 : 0;
      const lift = st.brow === 'raised' ? er * 0.35 : 0;
      p.line(x - sx * w, y - lift + tilt * er * 0.35, x + sx * w, y - lift - tilt * er * 0.35, ink);
    }
    if (f.my == null) return;
    // The mouth: from the voice while it speaks, else the pose or act, else a smile.
    const mc = f.lit ? 4 : 0, mw = f.mw, my = f.my;
    let mouth = st.mouth;
    if (c.talk) mouth = lvl > 0.62 ? 'talk2' : lvl > 0.22 ? 'talk1' : st.rest ?? 'closed';
    if (!mouth) mouth = st.happy > 0.5 ? 'grin' : 'closed';
    if (c.paused) mouth = c.t % 3 < 1.4 && big ? 'o' : 'flat';
    if (mouth === 'talk1' || mouth === 'talk2' || mouth === 'shout') {
      const h = mouth === 'shout' ? mw * 0.75 : mouth === 'talk2' ? mw * (0.45 + 0.25 * lvl) : mw * 0.28;
      p.ell(0, my + h * 0.3, mw * (mouth === 'talk1' ? 0.55 : 0.7), h, mc);
      if (big && !f.lit && h > px * 1.6) p.ell(0, my + h * 0.85, mw * 0.32, h * 0.3, 1); // the tongue
    } else if (mouth === 'o') p.ell(0, my + mw * 0.1, mw * 0.3, mw * 0.36, mc);
    else if (mouth === 'frown') p.arc(0, my + mw * 0.75, mw * 0.8, mw * 0.6, Math.PI + 0.55, TAU - 0.55, mc);
    else if (mouth === 'flat') p.line(-mw * 0.45, my, mw * 0.45, my, mc);
    else if (mouth === 'grin') {
      p.fill(-mw, my - mw * 0.1, mw, my + mw * 0.6, (X, Y) => (Y >= my - px * 0.4 && (X / mw) ** 2 + ((Y - my) / (mw * 0.62)) ** 2 <= 1 ? (f.lit ? 1 : 0) : null), 0);
    } else {
      // closed: a smile
      if (p.size === 'X') p.dot(0, my, mc);
      else p.arc(0, my - mw * 0.55, mw * 0.85, mw * 0.85, 0.5, Math.PI - 0.5, mc);
    }
  }

  // What it's doing, around the figure: sound arcs (listening), dots (thinking), a z (paused).
  function around(p, c, fx) {
    const { st, t } = c, big = p.size === 'L';
    if (p.size === 'X') {
      if (c.think) p.dot(fx.think[0], fx.think[1], Math.floor(t * 4) % 2 ? 4 : 2);
      return;
    }
    if (c.listen) {
      const h = clamp(st.heard ?? 0.35 + 0.3 * Math.abs(Math.sin(t * 4.1)), 0, 1);
      const n = big ? 3 : 2, gap = big ? 0.17 : 0.3;
      for (let i = 0; i < n; i++) {
        const on = h * n + 0.4 > i, r = fx.ear + i * gap;
        const l = on ? (i === 0 ? 4 : 3) : 1;
        for (const a of [0, Math.PI]) p.arc(0, fx.earY, r, r, a - 0.3, a + 0.3, l, { empty: true });
      }
    }
    if (c.think) for (let i = 0; i < 3; i++) {
      const on = Math.floor(t * 3.2) % 3 === i;
      const x = fx.think[0] + i * (big ? 0.2 : 0.32), y = fx.think[1] - (on ? p.px : 0);
      if (big) p.ell(x, y, p.px * 0.7, p.px * 0.7, on ? 4 : 2); else p.dot(x, y, on ? 4 : 2);
    }
    if (c.paused) {
      const rise = (t * 0.5) % 1;
      const [zx, zy] = fx.z, gx = p.gx(zx), gy = p.gy(zy) - Math.floor(rise * (big ? 4 : 2));
      stamp(p.G, big ? ['3333', '..3.', '.3..', '3333'] : ['33', '33'], gx, gy);
      if (big && rise > 0.4) stamp(p.G, ['22', '.2', '22'], gx + 5, gy - 3);
    }
  }

  // Paused: one level down all over (the top two levels only, so the figure still reads).
  const dim = (G) => { for (let i = 0; i < G.lv.length; i++) if (G.lv[i] >= 3) G.lv[i] -= 1; };

  // Arms: from the shoulder (sx, sy) to the hand, at rest or where the kit's pose puts it (st.hands, in the same
  // units). i: 0 the left hand, 1 the right.
  const handAt = (c, i, rest) => {
    const h = c.st.hands?.[i], a = clamp(c.st.arms ?? 0, 0, 1);
    return h && a > 0.05 ? [lerp(rest[0], h[0], a), lerp(rest[1], h[1], a)] : rest;
  };

  const SPECS = {
    // Balu: a rounded speech bubble with a tail, two eyes, arms with round hands and two short legs.
    jarvis: {
      fx: { ear: 1.06, earY: -0.2, think: [0.45, -1.02], z: [0.7, -1.05] },
      hands: true,
      draw(p, c) {
        const { st } = c, big = p.size !== 'X', px = p.px;
        // Legs and feet.
        if (big) for (const sx of [-1, 1]) {
          p.line(sx * 0.22, 0.52, sx * 0.22, 0.84, 2, 0.06, 1);
          p.ell(sx * 0.28, 0.9, 0.15, 0.07, 3, 1);
        }
        // Arms, behind the body.
        const H = [-1, 1].map((sx, i) => handAt(c, i, [sx * 1.08, 0.36 + (c.talk ? Math.sin(c.t * 5 + i) * 0.04 : 0)]));
        if (big) H.forEach(([hx, hy], i) => p.line((i ? 1 : -1) * 0.86, 0.05, hx, hy, 2, 0.05, 1));
        // The body: lit from above, #00F5C4 at the top to #00A38C below, a bright rim along the top.
        p.fill(-1, -0.85, 1, 0.9, (X, Y) => {
          const inBody = rrect(X, Y, -0.92, -0.8, 0.92, 0.56, 0.4) || inTri(X, Y, -0.66, 0.5, -0.28, 0.5, -0.84, 0.86);
          if (!inBody) return null;
          if (p.size === 'L' && Y < -0.3 && X < 0.4 && !rrect(X, Y, -0.92 + px * 0.8, -0.8 + px * 0.8, 0.92, 0.56, 0.4)) return 1;
          return 0.52 + 0.23 * (1 - (Y + 0.8) / 1.36);
        });
        // Hands, in front.
        if (big) H.forEach(([hx, hy]) => { p.ell(hx, hy, 0.13 + px, 0.13 + px, 0, 1); p.ell(hx, hy, 0.13, 0.13, 3, 1); if (p.size === 'L') p.dot(hx - 0.04, hy - 0.05, 4); });
        face(p, c, { ex: 0.33, ey: -0.24, er: p.size === 'X' ? 0.14 : 0.15, eye: 'dark', my: 0.16, mw: 0.2 });
        if (st.happy > 0.5 && p.size === 'L') for (const sx of [-1, 1]) p.dot(sx * 0.6, 0.0, 4); // cheeks
      },
    },

    // Hexa: the Daludi symbol come to life. A hexagon shell, a dark glass face, and the symbol's check mark for a smile.
    hexa: {
      fx: { ear: 1.08, earY: -0.1, think: [0.5, -1.12], z: [0.72, -1.1] },
      draw(p, c) {
        const { st, t, lvl } = c, px = p.px, big = p.size === 'L';
        const hex = (X, Y, r) => { const ax = Math.abs(X), ay = Math.abs(Y); return ax <= r * 0.866 && ay <= r - ax * 0.577; };
        const R0 = 0.98, R1 = R0 - Math.max(0.2, px * 1.5);
        p.fill(-1, -1, 1, 1, (X, Y) => {
          if (!hex(X, Y, R0)) return null;
          if (!hex(X, Y, R1)) {
            // A break in the shell at the upper right, as in the symbol.
            if (big && X > 0.42 && X < 0.68 && Y < -0.3 && Y > -0.62) return null;
            return 0.62 + 0.2 * (-Y * 0.6 - X * 0.3) + (c.talk ? lvl * 0.2 : 0);
          }
          return 0.12;
        });
        // The check mark: the smile. Its corner drops and its strokes open while it speaks.
        const d = c.talk ? lvl * 0.16 : st.happy > 0.5 ? 0.05 : 0;
        const w = big ? 0.07 : 0;
        if (!c.paused && !c.talk && st.mouth && st.mouth !== 'grin') face(p, c, { ex: 0.3, ey: -0.24, er: 0.12, eye: 'lit', my: 0.24, mw: 0.2, lit: true });
        else {
          face(p, c, { ex: 0.3, ey: -0.24, er: 0.12, eye: 'lit', my: null });
          if (c.paused) p.line(-0.18, 0.26, 0.18, 0.26, 3);
          else { p.line(-0.32, 0.1, -0.06, 0.34 + d, 4, w); p.line(-0.06, 0.34 + d, 0.5, -0.12 - d * 0.4, 4, w); }
        }
        // Two sparkles twinkling beside it.
        if (p.size !== 'X') for (const [x, y, ph] of [[1.06, -0.78, 0], [-1.04, 0.7, 2.1]]) {
          const tw = Math.sin(t * 2.2 + ph);
          if (tw < -0.3) continue;
          p.dot(x, y, tw > 0.4 ? 4 : 2);
          if (big && tw > 0.4) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.dot(x + dx * px, y + dy * px, 2);
        }
      },
    },

    // Anel: a glowing ring with a face inside it, and a fainter wobbling ring around that ripples when it speaks.
    anel: {
      fx: { ear: 1.02, earY: -0.05, think: [0.48, -1.04], z: [0.7, -1.02] },
      draw(p, c) {
        const { t, lvl } = c, px = p.px, big = p.size === 'L';
        const r0 = 0.64, w = Math.max(0.16, px * 1.3);
        // The outer ring, in dashes that turn; a ripple out from it on the loud parts of the voice.
        if (p.size !== 'X') {
          const spin = t * (c.think ? 2.4 : 0.6);
          p.arc(0, 0, 0.86, 0.86, 0, TAU, 2, { keep: (a) => Math.sin(a * 6 + spin) > -0.2 });
          if (c.talk && lvl > 0.3) p.arc(0, 0, 0.86 + 0.1 * lvl, 0.86 + 0.1 * lvl, 0, TAU, 3, { keep: (a) => Math.sin(a * 9 - t * 4) > 0 });
        }
        p.fill(-0.82, -0.82, 0.82, 0.82, (X, Y) => {
          const d = Math.hypot(X, Y);
          if (d > r0 + w / 2) return null;
          if (d < r0 - w / 2) return 0;
          // lit from the upper left, brighter while it speaks
          return 0.68 + 0.22 * (-(X + Y) / (r0 * 1.41)) + (c.talk ? lvl * 0.25 : 0);
        });
        face(p, c, { ex: 0.2, ey: -0.1, er: big ? 0.1 : 0.12, eye: 'lit', my: 0.2, mw: 0.15, lit: true });
      },
    },

    // Bit: a little robot. Antenna with a blinking tip, a rounded head with a dark visor, ear pods, a small body.
    bit: {
      fx: { ear: 1.0, earY: -0.2, think: [0.42, -1.14], z: [0.7, -1.1] },
      hands: true,
      draw(p, c) {
        const { t } = c, px = p.px, big = p.size !== 'X';
        // Antenna.
        p.line(0, -0.62, 0, -0.84, 2, 0, 1);
        p.ell(0, -0.92, 0.07, 0.07, c.talk || c.think || Math.sin(t * 3) > 0 ? 4 : 2, 1);
        // Body and arms.
        if (big) {
          const H = [-1, 1].map((sx, i) => handAt(c, i, [sx * 0.66, 0.82]));
          H.forEach(([hx, hy], i) => p.line((i ? 1 : -1) * 0.34, 0.5, hx, hy, 2, 0.04, 1));
          p.fill(-0.4, 0.34, 0.4, 0.9, (X, Y) => (rrect(X, Y, -0.36, 0.38, 0.36, 0.86, 0.14) ? 0.5 - (Y - 0.38) * 0.3 : null));
          p.ell(0, 0.6, 0.06, 0.06, c.talk ? 4 : Math.sin(t * 1.7) > 0 ? 3 : 2, 1);
          H.forEach(([hx, hy]) => { p.ell(hx, hy, 0.09 + px, 0.09 + px, 0, 1); p.ell(hx, hy, 0.09, 0.09, 3, 1); });
        }
        // Ear pods.
        for (const sx of [-1, 1]) p.ell(sx * 0.74, -0.16, 0.08, 0.17, 2, 1);
        // Head and visor.
        p.fill(-0.72, -0.7, 0.72, 0.4, (X, Y) => {
          if (Math.abs(X / 0.7) ** 3 + Math.abs((Y + 0.15) / 0.52) ** 3 >= 1) return null;
          if (Math.abs(X / 0.54) ** 4 + Math.abs((Y + 0.13) / 0.31) ** 4 < 1) return 0;
          return 0.7 - (Y + 0.6) * 0.22;
        });
        face(p, c, { ex: 0.23, ey: -0.2, er: 0.1, eye: 'lit', my: 0.03, mw: 0.14, lit: true, brows: false });
      },
    },

    // Tuba: a chubby little shark, seen from the front. A fin on top, side fins, a pale belly and a toothy grin.
    tuba: {
      fx: { ear: 1.08, earY: -0.15, think: [0.45, -1.14], z: [0.7, -1.08] },
      draw(p, c) {
        const { t, lvl, st } = c, px = p.px, big = p.size === 'L';
        const flap = Math.sin(t * (c.talk ? 7 : 2.6)) * 0.06;
        // Tail fins at the bottom, side fins, the dorsal fin.
        if (p.size !== 'X') {
          const sway = Math.sin(t * 2) * 0.05;
          p.fill(-0.6, 0.7, 0.6, 1.02, (X, Y) => (inTri(X, Y, -0.1 + sway, 0.72, -0.5 + sway, 1.0, 0.0 + sway, 0.84) || inTri(X, Y, 0.1 + sway, 0.72, 0.5 + sway, 1.0, 0.0 + sway, 0.84) ? 0.48 : null));
          for (const sx of [-1, 1]) p.fill(sx < 0 ? -1.04 : 0.5, 0.1, sx < 0 ? -0.5 : 1.04, 0.66, (X, Y) => (inTri(X, Y, sx * 0.56, 0.16, sx * 0.62, 0.5, sx * 1.0, 0.58 - flap * sx) ? 0.5 : null));
        }
        p.fill(-0.3, -1.02, 0.24, -0.4, (X, Y) => (inTri(X, Y, -0.24, -0.44, 0.2, -0.44, -0.06, -1.0) ? 0.62 + (-0.44 - Y) * 0.3 : null));
        // The body, a pale belly.
        p.fill(-0.72, -0.66, 0.72, 0.86, (X, Y) => {
          const e = (X / 0.7) ** 2 + ((Y - 0.1) / 0.74) ** 2;
          if (e > 1) return null;
          if ((X / 0.4) ** 2 + ((Y - 0.56) / 0.3) ** 2 < 1) return 0.8;
          return 0.55 - Y * 0.12;
        });
        // Gills.
        if (big) for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) p.line(sx * (0.5 + i * 0.07), -0.02, sx * (0.48 + i * 0.07), 0.14, 1);
        face(p, c, { ex: 0.3, ey: -0.12, er: big ? 0.13 : 0.15, eye: 'white', rim: true, my: null });
        // The grin: a dark band with white teeth; it opens with the voice.
        const my = 0.27, mw = big ? 0.34 : 0.3;
        if (c.paused) { p.line(-mw * 0.6, my, mw * 0.6, my, 0); return; }
        const open = c.talk ? lvl * 0.2 : st.mouth === 'o' || st.mouth === 'shout' ? 0.14 : 0;
        const frown = !c.talk && st.mouth === 'frown';
        p.fill(-mw, my - 0.12, mw, my + 0.3, (X, Y) => {
          const cy = my + (frown ? 1 : -1) * (X / mw) ** 2 * 0.1;
          return Math.abs(X) <= mw && Y >= cy - px * 0.5 && Y <= cy + Math.max(px * 0.9, open + px * 0.5) ? 0 : null;
        }, 0);
        if (big) for (let x = -mw + px; x < mw - px * 0.5; x += px * 2) {
          const cy = my + (frown ? 1 : -1) * (x / mw) ** 2 * 0.1;
          p.dot(x, cy, 4);
          if (open > px * 1.5) p.dot(x + px, cy + open, 4);
        }
      },
    },

    // Mangue: a little mangrove crab. Eyes up on stalks, two big claws, three legs a side.
    mangue: {
      fx: { ear: 1.12, earY: -0.05, think: [0.5, -0.98], z: [0.72, -0.95] },
      hands: true,
      draw(p, c) {
        const { t, lvl } = c, px = p.px, big = p.size !== 'X';
        // Legs.
        if (big) for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
          const kx = sx * (0.74 + i * 0.06), ky = 0.36 + i * 0.12, wig = Math.sin(t * 6 + i * 2) * (c.talk ? 0.03 : 0.012);
          p.line(sx * 0.48, 0.34 + i * 0.1, kx, ky - 0.06 + wig, 2, 0, 1);
          p.line(kx, ky - 0.06 + wig, kx + sx * 0.1, ky + 0.2, 2, 0, 1);
        }
        // Claws on arms (they go where the kit's hands go), the pincer opening and closing.
        const H = [-1, 1].map((sx, i) => handAt(c, i, [sx * 0.8, -0.3]));
        const nip = c.talk ? 0.3 + lvl * 0.7 : 0.25 + 0.25 * Math.max(0, Math.sin(t * 1.3));
        H.forEach(([hx, hy], i) => {
          const sx = i ? 1 : -1;
          if (big) p.line(sx * 0.5, 0.18, hx, hy + 0.14, 2, 0.04, 1);
          const cr = big ? 0.2 : 0.24;
          p.fill(hx - cr - 0.05, hy - cr - 0.05, hx + cr + 0.05, hy + cr + 0.05, (X, Y) => {
            const dx = X - hx, dy = Y - hy;
            if ((dx / cr) ** 2 + (dy / (cr * 1.1)) ** 2 > 1) return null;
            // the notch: a wedge cut from the top, wider as it opens
            if (dy < 0 && Math.abs(dx + sx * cr * 0.15) < -dy * nip * 0.9) return null;
            return 0.66 - dy * 0.4;
          });
        });
        // Eye stalks and eyes.
        for (const sx of [-1, 1]) p.line(sx * 0.18, 0.0, sx * 0.21, -0.28, 2, big ? 0.03 : 0, 1);
        // The body: a wide oval shell.
        p.fill(-0.66, -0.12, 0.66, 0.7, (X, Y) => ((X / 0.64) ** 2 + ((Y - 0.28) / 0.38) ** 2 > 1 ? null : 0.62 - (Y - 0.1) * 0.35));
        face(p, c, { ex: 0.21, ey: -0.38, er: big ? 0.12 : 0.15, eye: 'white', rim: true, my: 0.32, mw: 0.17 });
        if (p.size === 'L') for (const sx of [-1, 1]) p.dot(sx * 0.4, 0.3, 4); // cheeks
      },
    },

    // Órbita: a small banded planet with a face, a tilted ring round it and a moon on its own orbit.
    orbita: {
      fx: { ear: 1.12, earY: -0.12, think: [0.46, -0.98], z: [0.68, -0.92] },
      draw(p, c) {
        const { t, lvl } = c, px = p.px, big = p.size === 'L';
        st0(c);
        const spin = c.st.spin, r = 0.54, tilt = -0.22;
        const rot = (x, y, q) => [x * Math.cos(q) - y * Math.sin(q), x * Math.sin(q) + y * Math.cos(q)];
        const lv = c.listen || c.talk ? 4 : 3;
        // The moon: round a wider, steeper orbit, a short trail behind it; hidden while it's behind the planet.
        const moon = (back) => {
          for (let i = (big ? 2 : 0); i >= 0; i--) {
            const a = spin * 1.1 - i * 0.22, behind = Math.sin(a) < 0;
            if (behind !== back) continue;
            const [X, Y] = rot(Math.cos(a) * 0.92, Math.sin(a) * 0.42, 0.55);
            if (behind && Math.hypot(X, Y) < r + px) continue;
            if (i) p.dot(X, Y, 3 - i); else p.ell(X, Y, big ? 0.075 : 0.05, big ? 0.075 : 0.05, 4, 1);
          }
        };
        // The back of the ring and the moon behind the planet.
        if (p.size !== 'X') moon(true);
        p.arc(0, 0, 1.0, 0.24, Math.PI, TAU, big ? 2 : 1, { rot: tilt, fig: 1 });
        // The planet: banded, lit from the upper left; the bands drift while it thinks.
        const drift = c.think ? t * 0.8 : t * 0.12;
        p.fill(-r, -r, r, r, (X, Y) => {
          if (Math.hypot(X, Y) > r) return null;
          const band = Math.sin((Y + X * 0.2) * (big ? 10 : 6) + drift) > 0.4 ? -0.16 : 0;
          return 0.62 + 0.12 * (-(X + Y) / r) + band + (c.talk ? lvl * 0.12 : 0);
        });
        face(p, c, { ex: 0.2, ey: -0.1, er: big ? 0.085 : 0.1, eye: 'dark', my: 0.13, mw: 0.14 });
        // The front of the ring, over it, and the moon in front.
        const keep = (a) => Math.hypot(...rot(Math.cos(a), Math.sin(a) * 0.24, tilt)) > r * 0.98 || Math.sin(a) > 0;
        p.arc(0, 0, 1.0, 0.24, 0, Math.PI, lv, { rot: tilt, fig: 1, keep });
        if (big) p.arc(0, px * 0.9, 0.96, 0.22, 0.15, Math.PI - 0.15, 2, { rot: tilt, fig: 1 });
        if (p.size !== 'X') moon(false);
      },
    },

    // Holo: a hologram, as in the films: a wireframe globe with a face, rings turning round it, lit from a projector
    // base below; scan lines run down it and it flickers now and then. Its own cyan.
    holo: {
      fx: { ear: 1.0, earY: -0.12, think: [0.42, -1.06], z: [0.66, -1.0] },
      pal: [[2, 8, 12], [0, 84, 100], [0, 176, 196], [70, 236, 250], [218, 252, 255]],
      draw(p, c) {
        const { t, lvl } = c, px = p.px, big = p.size === 'L', G = p.G;
        st0(c);
        const spin = c.st.spin, cy = -0.12, r = 0.6;
        // The projector: a beam up from a ring on the floor.
        if (p.size !== 'X') {
          p.fill(-0.56, 0.4, 0.56, 0.86, (X, Y) => {
            const u = (Y - 0.42) / 0.44, half = lerp(0.24, 0.48, u);
            return Math.abs(X) < half && (Math.abs(X) > half - px * 1.2 || (Math.round(X * p.s) + Math.round(Y * p.s)) % 3 === 0) ? 0.2 + u * 0.1 : null;
          }, 0);
          p.ell(0, 0.9, 0.56, 0.12, 2, 1);
          p.ell(0, 0.9, 0.42, 0.065, 1, 1);
          p.arc(0, 0.9, 0.56, 0.12, 0.2, Math.PI - 0.2, 3, { fig: 1 });
          if (big) for (let i = 0; i < 3; i++) p.dot((i - 1) * 0.22, 0.96, Math.sin(t * 4 + i * 2) > 0 ? 4 : 2);
        }
        // Rings round the globe: two arcs turning, ticks beyond them.
        if (p.size !== 'X') {
          const a = spin * 0.7;
          p.arc(0, cy, 0.78, 0.78, a, a + 1.2, 2); p.arc(0, cy, 0.78, 0.78, a + Math.PI, a + Math.PI + 1.2, 2);
          if (big) for (let i = 0; i < 12; i++) { const b = (i / 12) * TAU - spin * 0.25; p.dot(Math.cos(b) * 0.9, cy + Math.sin(b) * 0.9, i % 3 ? 1 : 2); }
        }
        // The globe: see-through, a rim, turning meridians and three parallels.
        p.fill(-r, cy - r, r, cy + r, (X, Y) => (Math.hypot(X, Y - cy) < r && (Math.round(X * p.s) + 3 * Math.round(Y * p.s)) % 7 === 0 ? 0.24 : null), 0);
        for (let j = 0; j < 3; j++) {
          const ph = spin + (j * Math.PI) / 3, rx = r * Math.abs(Math.cos(ph));
          if (rx > px * 0.6) p.arc(0, cy, rx, r, 0, TAU, Math.sin(ph) > 0 ? 2 : 1);
        }
        for (const lat of big ? [-0.32, 0, 0.32] : [0]) { const w = Math.sqrt(r * r - lat * lat); p.arc(0, cy + lat, w, w * 0.16, 0, TAU, 2); }
        p.arc(0, cy, r, r, 0, TAU, 3, { fig: 1 });
        // The face: two glowing eyes and a mouth that becomes a waveform while it speaks.
        face(p, c, { ex: 0.2, ey: cy - 0.08, er: big ? 0.08 : 0.11, eye: 'lit', my: null, brows: false });
        const my = cy + 0.2;
        if (c.talk && p.size !== 'X') {
          for (let x = -0.24; x <= 0.24; x += px) p.dot(x, my + Math.sin(x * 24 + t * 18) * lvl * 0.07, 4);
        } else face(p, c, { ex: 0.2, ey: cy - 0.08, er: 0, eye: 'none', my, mw: 0.16, lit: true, brows: false });
        if (p.size === 'X') return;
        // Scan lines (every other row a touch darker), a brighter band running down, and now and then a flicker:
        // a slice of rows slips sideways.
        const band = p.gy(cy - r + ((t * 0.7) % 1.6)), y0 = p.gy(cy - r - 0.25), y1 = p.gy(0.4);
        for (let gy = y0; gy <= y1; gy++) for (let gx = G.x0; gx < G.x0 + G.w; gx++) {
          const l = get(G, gx, gy);
          if (l < 1) continue;
          if (Math.abs(gy - band) < 1) set(G, gx, gy, Math.min(4, l + 1));
          else if (gy & 1 && l > 1 && l < 4) set(G, gx, gy, l - 1);
        }
        const glitch = t % 3.3 < 0.09 || (c.talk && lvl > 0.85 && t % 0.7 < 0.05);
        if (glitch) {
          const g0 = p.gy(cy + Math.sin(t * 7) * r * 0.6), sh = t % 0.2 < 0.1 ? 1 : -1;
          for (let gy = g0; gy < g0 + 2; gy++) {
            const row = []; for (let gx = G.x0; gx < G.x0 + G.w; gx++) row.push(get(G, gx, gy));
            row.forEach((l, i) => set(G, G.x0 + i + sh, gy, l));
          }
        }
      },
    },
  };
  // A turning angle that keeps going while it's busy (shared with the globe's st.spin; reset when the look changes).
  const st0 = (c) => {
    const busy = c.think || c.talk || c.listen || !!c.st.act;
    c.st.spin = (c.st.spin ?? 0) + (c.think ? 2.6 : busy ? 1.4 : c.paused ? 0.15 : 0.6) * Math.min(0.05, c.st.dt ?? 0.016);
  };

  function drawMascot(k, spec, cx, cy, s, st, size) {
    const t = st.t ?? 0, A = st.act;
    const paused = (st.sleepy ?? 0) > 0.5 && st.mode == null && !A;
    const shake = A === 'upset' && (st.actA ?? 0) % 0.9 < 0.32 ? Math.round(Math.sin(t * 48)) : 0;
    cx = Math.round(cx) + shake; cy = Math.round(cy) + (paused ? 1 : 0);
    const m = Math.ceil(s * 1.7) + 3;
    const G = grid(cx - m, cy - m, 2 * m + 1, 2 * m + 1);
    const p = painter(k, G, cx, cy, s, size);
    const c = { st, t, A, size, lvl: talkLevel(st), paused, talk: st.mode === 'talk', think: st.mode === 'think', listen: st.mode === 'listen' };
    spec.draw(p, c);
    outline(G, () => true);
    if (paused) dim(G);
    around(p, c, spec.fx);
    return G;
  }

  const mascot = (id) => {
    const spec = SPECS[id];
    return {
      mascot: true, pal: spec.pal ?? null, hands: !!spec.hands,
      level: talkLevel,
      // The body: cx, cy (cells) the body point, rad its radius in cells. k: { put, L, th }.
      body(k, cx, cy, rad, st) { flush(k, drawMascot(k, spec, cx, cy, rad, st, rad >= 9 ? 'L' : 'S')); },
      // Pointer form: a pixel arrow tip at the hotspot (hx, hy), the mascot small beside it.
      cursor(k, cx, cy, hx, hy, st) {
        const G = drawMascot(k, spec, cx + 3, cy + 3, 4.6, st, 'X');
        const ARROW = ['4', '44', '444', '4444', '44', '.4'];
        ARROW.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') set(G, hx + i, hy + j, 4, 1); });
        outline(G, () => true);
        flush(k, G);
      },
    };
  };
  // Balu is 'jarvis': the id saved settings and the default use.
  R.mascots = Object.fromEntries(Object.keys(SPECS).map((id) => [id, mascot(id)]));
})();
