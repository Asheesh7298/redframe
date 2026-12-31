import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

export function xdo(...args: string[]) {
  return execFileSync("xdotool", args, { encoding: "utf8", timeout: 5000 }).trim();
}

export async function expectTitle(id: string, expected: string) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (xdo("getwindowname", id) === expected) return;
    await sleep(30);
  }
  assert.equal(xdo("getwindowname", id), expected);
}
