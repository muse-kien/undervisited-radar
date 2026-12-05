// Station Kestrel-14 — Breakout Barometer (entrypoint).
//
// The harness leaves one snapshot at /input/<id>.in and expects the
// answer at /output/<id>.out; two explicit path arguments override both
// for local runs. The program is deterministic end to end: no clock, no
// randomness, no network, no environment reads in the scoring path.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { solve } from "./lib/solve.ts";
import type { Snapshot } from "./lib/types.ts";

function pickPaths(): { from: string; to: string } {
  const args = process.argv.slice(2);
  if (args.length >= 2) return { from: args[0], to: args[1] };
  const names = readdirSync("/input")
    .filter((name) => name.endsWith(".in"))
    .sort();
  if (names.length === 0) throw new Error("no snapshot found under /input");
  const base = names[0].slice(0, -".in".length);
  return { from: join("/input", names[0]), to: join("/output", `${base}.out`) };
}

function run(): void {
  const { from, to } = pickPaths();
  const snapshot = JSON.parse(readFileSync(from, "utf8")) as Snapshot;
  const { rankedIds } = solve(snapshot);

  // Last-line invariant guard, independent of the selection code: only
  // ids of games in this snapshot with visits < 25,000, each at most
  // once, at most ten of them.
  const allowed = new Set<string>();
  for (const g of snapshot.games) {
    if (g.visits < 25000) allowed.add(g.id);
  }
  const seen = new Set<string>();
  const answer: string[] = [];
  for (const id of rankedIds) {
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    answer.push(id);
    if (answer.length === 10) break;
  }

  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, `${JSON.stringify({ ranked: answer })}\n`);
}

run();
