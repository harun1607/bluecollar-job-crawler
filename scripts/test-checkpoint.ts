/**
 * Tes perilaku checkpoint.
 *
 * Fokus: `touch()` (C4) — channel yang tidak punya pesan baru harus tetap
 * memperbarui `updatedAt`, tanpa menggeser `lastMessageId`.
 *
 * Jalankan: npx tsx scripts/test-checkpoint.ts
 */

import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CheckpointManager } from "../src/checkpoint.ts";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.log(`  [FAIL] ${name}`);
    console.log(`         ${(err as Error).message}`);
    failed++;
  }
}

const dir = await mkdtemp(path.join(tmpdir(), "checkpoint-test-"));
const file = path.join(dir, "checkpoint.json");

try {
  await test("channel tanpa pesan baru: updatedAt diperbarui, lastMessageId tetap", async () => {
    const cp = new CheckpointManager(file);
    await cp.load();
    cp.set("lokerjakarta", 1042);
    await cp.save();

    const lama = cp.get("lokerjakarta");
    assert.ok(lama);

    await new Promise((resolve) => setTimeout(resolve, 5));
    cp.touch("lokerjakarta");
    await cp.save();

    const baru = cp.get("lokerjakarta");
    assert.ok(baru);
    assert.equal(baru.lastMessageId, 1042, "lastMessageId tidak boleh bergeser");
    assert.notEqual(baru.updatedAt, lama.updatedAt, "updatedAt harus diperbarui");
  });

  await test("touch pada channel yang belum punya checkpoint tidak error", async () => {
    const cp = new CheckpointManager(file);
    await cp.load();
    cp.touch("channel-yang-tidak-ada");
    assert.equal(cp.has("channel-yang-tidak-ada"), false);
  });

  await test("checkpoint bertahan setelah dimuat ulang", async () => {
    const cp = new CheckpointManager(file);
    await cp.load();
    assert.equal(cp.getLastMessageId("lokerjakarta"), 1042);
  });
} finally {
  await rm(dir, { recursive: true, force: true });
}

console.log(`\n  ${passed} lulus, ${failed} gagal\n`);
if (failed > 0) process.exit(1);
