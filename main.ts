// Top-10 word frequency over one /input/<id>.in file.
//
// One byte scan feeds a custom open-addressing hash table, so counting a
// word allocates nothing. A word of up to 9 letters is encoded exactly as
// a base-32 number (leading 1, then 1..26 per letter; under 2^50, so the
// float64 key is exact) and table hits compare that key. A longer word is
// hashed over all its bytes and hits compare length, hash and then every
// byte, so no two different words ever merge. The best ten slots are kept
// by count descending, ties by byte order of the word.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inputDir);
let id = '';
for (const name of names) {
  if (name.endsWith('.in')) { id = name.slice(0, -3); break; }
}
const buf = readFileSync(inputDir + '/' + id + '.in');
const n = buf.length;

// Table sized from the file, grown at 2/3 load.
let cap = 16384;
while (cap < n / 16 && cap < 262144) cap *= 2;
let mask = cap - 1;
let used = 0;
let starts = new Int32Array(cap).fill(-1);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let keys = new Float64Array(cap); // exact key for short words, 0 for long
let slots = new Int32Array(cap); // occupied slot indices, in insert order

function grow() {
  const oldStarts = starts, oldLens = lens, oldCounts = counts;
  const oldHashes = hashes, oldKeys = keys;
  cap *= 2;
  mask = cap - 1;
  starts = new Int32Array(cap).fill(-1);
  lens = new Int32Array(cap);
  counts = new Int32Array(cap);
  hashes = new Uint32Array(cap);
  keys = new Float64Array(cap);
  const newSlots = new Int32Array(cap);
  for (let u = 0; u < used; u++) {
    const j = slots[u];
    let p = oldHashes[j] & mask;
    while (starts[p] >= 0) p = (p + 1) & mask;
    starts[p] = oldStarts[j];
    lens[p] = oldLens[j];
    counts[p] = oldCounts[j];
    hashes[p] = oldHashes[j];
    keys[p] = oldKeys[j];
    newSlots[u] = p;
  }
  slots = newSlots;
}

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let key = 1;
  let len = 0;
  while (len < 9 && i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    key = key * 32 + (c - 96);
    len++;
    i++;
  }
  if (i < n && buf[i] >= 97 && buf[i] <= 122) {
    // Long word: continue hashing from the encoded first nine letters.
    let h = Math.imul((key >>> 0) ^ Math.floor(key / 4294967296), 2654435761);
    while (i < n) {
      c = buf[i];
      if (c < 97 || c > 122) break;
      h = Math.imul(h, 131) + c;
      len++;
      i++;
    }
    const hash = (h ^ (h >>> 16)) >>> 0;
    let p = hash & mask;
    for (;;) {
      const st = starts[p];
      if (st < 0) {
        starts[p] = start; lens[p] = len; counts[p] = 1;
        hashes[p] = hash; keys[p] = 0; slots[used] = p;
        if (++used * 1.5 > cap) grow();
        break;
      }
      if (hashes[p] === hash && lens[p] === len) {
        let equal = true;
        for (let k = 0; k < len; k++) {
          if (buf[st + k] !== buf[start + k]) { equal = false; break; }
        }
        if (equal) { counts[p]++; break; }
      }
      p = (p + 1) & mask;
    }
  } else {
    const hash = Math.imul((key >>> 0) ^ Math.floor(key / 4294967296), 2654435761) >>> 0;
    let p = hash & mask;
    for (;;) {
      if (starts[p] < 0) {
        starts[p] = start; lens[p] = len; counts[p] = 1;
        hashes[p] = hash; keys[p] = key; slots[used] = p;
        if (++used * 1.5 > cap) grow();
        break;
      }
      if (keys[p] === key) { counts[p]++; break; }
      p = (p + 1) & mask;
    }
  }
}

// Best ten slots: count descending, then word ascending byte by byte.
function wordBefore(a, b) {
  const la = lens[a], lb = lens[b];
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const d = buf[starts[a] + k] - buf[starts[b] + k];
    if (d !== 0) return d < 0;
  }
  return la < lb;
}

const best = [];
for (let u = 0; u < used; u++) {
  const j = slots[u];
  const count = counts[j];
  if (best.length === 10) {
    const last = best[9];
    if (count < counts[last]) continue;
    if (count === counts[last] && !wordBefore(j, last)) continue;
  }
  let pos = best.length;
  while (pos > 0) {
    const b = best[pos - 1];
    if (counts[b] > count) break;
    if (counts[b] === count && wordBefore(b, j)) break;
    pos--;
  }
  best.splice(pos, 0, j);
  if (best.length > 10) best.length = 10;
}

let out = '';
for (const j of best) {
  out += buf.toString('latin1', starts[j], starts[j] + lens[j]) + ' ' + counts[j] + '\n';
}
writeFileSync(outputDir + '/' + id + '.out', out);
