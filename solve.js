// solve.js — a faster drop-in for makefun-diff 1.0.0.
//
// Authored from the competition spec: exact Myers line diff with the spec's
// deletion-on-tie rule, and the makefun-diff patch format.
// Node 22 stdlib only. Deterministic. No state kept between calls.

export function run(input) {
  const oldText = input.old == null ? '' : input.old;
  const newText = input.new == null ? '' : input.new;
  return diffPatch(oldText, newText);
}

// Cut a text into lines after every '\n' (the only separator; '\r' is part
// of its line). A last line with no '\n' is a line too. Empty text: no lines.
function splitLines(text) {
  const lines = [];
  let start = 0;
  const len = text.length;
  while (start < len) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) {
      lines.push(text.slice(start));
      break;
    }
    lines.push(text.slice(start, nl + 1));
    start = nl + 1;
  }
  return lines;
}

function diffPatch(oldText, newText) {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const n = oldLines.length;
  const m = newLines.length;

  // Intern lines so equality is a fast integer compare in the hot loop.
  const ids = new Map();
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  let next = 0;
  for (let i = 0; i < n; i++) {
    const s = oldLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = next;
      next++;
      ids.set(s, id);
    }
    a[i] = id;
  }
  for (let j = 0; j < m; j++) {
    const s = newLines[j];
    let id = ids.get(s);
    if (id === undefined) {
      id = next;
      next++;
      ids.set(s, id);
    }
    b[j] = id;
  }

  // Common prefix of lines is kept, then the common suffix of the lines left.
  let pre = 0;
  while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;

  const mid = myersOps(a, pre, n - pre - suf, b, pre, m - pre - suf);

  // Full op list for the file: prefix keeps, middle ops, suffix keeps.
  // 0 = keep, 1 = delete, 2 = insert.
  const all = new Array(pre + mid.length + suf);
  let w = 0;
  for (let i = 0; i < pre; i++) all[w++] = 0;
  for (let i = 0; i < mid.length; i++) all[w++] = mid[i];
  for (let i = 0; i < suf; i++) all[w++] = 0;

  return emitPatch(oldLines, newLines, all);
}

// Myers's greedy search on a[offA .. offA+n2) vs b[offB .. offB+m2).
// Returns op kinds for the middle section: 0 keep, 1 delete, 2 insert.
// Tie rule (per spec): when a deletion and an insertion reach the same
// point, the deletion's path is kept (jsdiff takes the insertion's).
// On each diagonal the path reaching furthest into the old text is kept,
// no edge diagonal is pruned, and every run of equal lines is followed
// as far as it goes. The first path to reach both ends is the script.
function myersOps(a, offA, n2, b, offB, m2) {
  if (n2 === 0) {
    const ops = new Array(m2);
    for (let i = 0; i < m2; i++) ops[i] = 2;
    return ops;
  }
  if (m2 === 0) {
    const ops = new Array(n2);
    for (let i = 0; i < n2; i++) ops[i] = 1;
    return ops;
  }
  const max = n2 + m2;
  const off = max;
  const v = new Int32Array(2 * max + 1);
  const trace = [];
  let D = -1;
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d, off + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[off + k - 1] + 1 < v[off + k + 1])) {
        x = v[off + k + 1];
      } else {
        x = v[off + k - 1] + 1;
      }
      let y = x - k;
      while (x < n2 && y < m2 && a[offA + x] === b[offB + y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n2 && y >= m2) {
        D = d;
        break outer;
      }
    }
  }
  // Backtrack from (n2, m2) along the recorded furthest paths.
  const rev = [];
  let x = n2;
  let y = m2;
  for (let d = D; d >= 1; d--) {
    const vd = trace[d];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && vAt(vd, d, k - 1) + 1 < vAt(vd, d, k + 1))) {
      prevK = k + 1;
    } else {
      prevK = k - 1;
    }
    const prevX = vAt(vd, d, prevK);
    const prevY = prevX - prevK;
    let ex;
    let ey;
    if (prevK === k + 1) {
      ex = prevX;
      ey = prevY + 1;
    } else {
      ex = prevX + 1;
      ey = prevY;
    }
    while (x > ex && y > ey) {
      rev.push(0);
      x--;
      y--;
    }
    if (prevK === k + 1) {
      rev.push(2);
      y--;
    } else {
      rev.push(1);
      x--;
    }
  }
  while (x > 0 && y > 0) {
    rev.push(0);
    x--;
    y--;
  }
  rev.reverse();
  return rev;
}

// Value of diagonal kk in the V snapshot of depth d-1 (trace[d]).
// Diagonals outside [-d, d] were never reached: 0, as in the full array.
function vAt(vd, d, kk) {
  const idx = kk + d;
  if (idx < 0 || idx >= vd.length) return 0;
  return vd[idx];
}

// Render the patch: header line, then one hunk per group of change runs.
// Each run of changes lists its deletions before its insertions and shows
// up to 3 kept lines before and after it; two runs at most 6 kept lines
// apart share a hunk.
function emitPatch(oldLines, newLines, ops) {
  const n = oldLines.length;
  const m = newLines.length;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === 1) deleted++;
    else if (ops[i] === 2) inserted++;
  }

  // Maximal runs of changes.
  const runs = [];
  let i = 0;
  const L = ops.length;
  while (i < L) {
    while (i < L && ops[i] === 0) i++;
    if (i >= L) break;
    let j = i;
    while (j < L && ops[j] !== 0) j++;
    runs.push([i, j]);
    i = j;
  }

  // Group runs into hunks.
  const hunks = [];
  for (let r = 0; r < runs.length; ) {
    let last = r;
    while (last + 1 < runs.length && runs[last + 1][0] - runs[last][1] <= 6) last++;
    let start = runs[r][0];
    let c = 0;
    while (start > 0 && ops[start - 1] === 0 && c < 3) {
      start--;
      c++;
    }
    let end = runs[last][1];
    c = 0;
    while (end < L && ops[end] === 0 && c < 3) {
      end++;
      c++;
    }
    hunks.push([start, end]);
    r = last + 1;
  }

  const out = [];
  out.push('makefun-diff/1 old=' + n + ' new=' + m + ' hunks=' + hunks.length + ' deleted=' + deleted + ' inserted=' + inserted + '\n');

  let ai = 0;
  let bi = 0;
  let opIdx = 0;
  for (let h = 0; h < hunks.length; h++) {
    const hs = hunks[h][0];
    const he = hunks[h][1];
    while (opIdx < hs) {
      ai++;
      bi++;
      opIdx++;
    }
    const aiStart = ai;
    const biStart = bi;
    const body = [];
    let idx = hs;
    while (idx < he) {
      const o = ops[idx];
      if (o === 0) {
        body.push(emitLine('=', oldLines[ai]));
        ai++;
        bi++;
        idx++;
      } else {
        const dels = [];
        const inss = [];
        while (idx < he && ops[idx] !== 0) {
          if (ops[idx] === 1) {
            dels.push(ai);
            ai++;
          } else {
            inss.push(bi);
            bi++;
          }
          idx++;
        }
        for (let t = 0; t < dels.length; t++) body.push(emitLine('-', oldLines[dels[t]]));
        for (let t = 0; t < inss.length; t++) body.push(emitLine('+', newLines[inss[t]]));
      }
    }
    out.push('@ ' + (aiStart + 1) + ' ' + (ai - aiStart) + ' ' + (biStart + 1) + ' ' + (bi - biStart) + '\n');
    for (let t = 0; t < body.length; t++) out.push(body[t]);
    opIdx = he;
  }
  return out.join('');
}

// One patch line: marker + line. A line that ends its text with no newline
// is written with one and followed by a line '%'.
function emitLine(marker, line) {
  if (line.charCodeAt(line.length - 1) === 10) return marker + line;
  return marker + line + '\n%\n';
}
