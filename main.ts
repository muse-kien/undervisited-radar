// Station Kestrel-14 — Breakout Barometer.
// Reads one snapshot from /input/<id>.in and writes {"ranked": [...]} to
// /output/<id>.out. For local runs, two arguments override the paths:
//   node main.ts <input-file> <output-file>
// The program is fully deterministic: no randomness, no clock, no network.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Snapshot } from "./lib/types.ts";
import { solve } from "./lib/solve.ts";

function resolvePaths(): { input: string; output: string } {
  const args = process.argv.slice(2);
  if (args.length >= 2) return { input: args[0], output: args[1] };
  const inDir = "/input";
  const files = readdirSync(inDir).filter((f) => f.endsWith(".in")).sort();
  if (files.length === 0) throw new Error("no .in file under /input");
  const name = files[0];
  return { input: join(inDir, name), output: join("/output", name.replace(/\.in$/, ".out")) };
}

function main(): void {
  const { input, output } = resolvePaths();
  const snapshot = JSON.parse(readFileSync(input, "utf8")) as Snapshot;

  const { rankedIds } = solve(snapshot);

  // Final invariant guard: only eligible ids from this snapshot, unique,
  // at most ten. The selection already guarantees this; the guard makes a
  // violation impossible rather than merely unlikely.
  const eligible = new Set<string>();
  for (const g of snapshot.games) if (g.visits < 25000) eligible.add(g.id);
  const seen = new Set<string>();
  const safe: string[] = [];
  for (const id of rankedIds) {
    if (!eligible.has(id) || seen.has(id)) continue;
    seen.add(id);
    safe.push(id);
    if (safe.length === 10) break;
  }

  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, JSON.stringify({ ranked: safe }) + "\n");
}

main();
