/* The menu song: a different one each time the game is opened. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path'), at = f => path.join(__dirname, '..', f);
globalThis.window = globalThis; for (const f of ['js/core.js', 'js/audio.js']) vm.runInThisContext(fs.readFileSync(at(f), 'utf8'), { filename: f });
const G = globalThis.G;

test('every song comes up, and never the one that played last time', () => {
  const seen = new Set(); let last = null; const r = G.rng(5);
  for (let i = 0; i < 400; i++) { const s = G.pickSong(last, r()); assert.notEqual(s, last); assert.ok(G.SONGS.includes(s)); seen.add(s); last = s; }
  assert.equal(seen.size, G.SONGS.length); assert.ok(G.SONGS.includes(G.pickSong('gone', .9999)));
});
test('every song is there, small enough for a phone, and long enough to loop', () => {
  assert.equal(G.SONGS.length, 10);
  for (const s of G.SONGS) { const f = at(`assets/menu/${s}.js`), w = {}; assert.ok(fs.statSync(f).size < 1.4e6, s); new Function('window', fs.readFileSync(f, 'utf8'))(w); assert.ok(w.NH_SONG.loop > 15 && w.NH_SONG.loop < 90, s); assert.match(w.NH_SONG.mp3, /^[A-Za-z0-9+/=]+$/); }
});
