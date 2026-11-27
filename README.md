[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/heraltmosses54-pixel/diff-speed-20261127/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/heraltmosses54-pixel/diff-speed-20261127/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

# Diff two texts faster

A faster drop-in for make.fun's own `makefun-diff` 1.0.0: an exact Myers
line diff with the makefun-diff patch format, written from the competition
spec in Node 22 stdlib only — no dependencies, no network, deterministic.

- `solve.js` — ES module. `run(input)` returns makefun-diff's patch of
  `{ old, new }` as one JSON string.
- `main.ts` — the program the harness runs: reads `/input/cases.json`,
  answers every case with `run`, writes `/output/answers.json`.

How it is fast: lines are interned to integer ids (equality is one integer
compare in the hot loop), the common prefix and suffix are trimmed before
the search, and Myers runs on typed arrays with a slice-per-depth trace
for the backtrack. Exactness first: the search keeps the deletion's path
when a deletion and an insertion reach the same point, follows every run
of equal lines as far as it goes, and never moves past either text's end.

## License

MIT — see [LICENSE](LICENSE).
