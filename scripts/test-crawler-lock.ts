/**
 * Uji lock proses crawler (src/crawler-lock.ts).
 *
 * Tidak menjalankan crawl sungguhan — hanya file lock di folder sementara.
 *
 * Jalankan: npx tsx scripts/test-crawler-lock.ts
 */

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  acquireLock,
  readLockPid,
  releaseLock,
} from "../src/crawler-lock.ts";

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  return (async () => {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err) {
      console.log(`  [FAIL] ${name}`);
      console.log(`         ${(err as Error).message}`);
      failed++;
    }
  })();
}

// ---------------------------------------------------------------------------
// Uji
// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  console.log("\nUji Lock Proses Crawler\n");

  const tmpDir = await mkdtemp(path.join(tmpdir(), "crawler-lock-"));
  const lockFile = path.join(tmpDir, ".crawler.lock");

  await test("belum ada lock → lock diambil dan berisi PID proses", async () => {
    const acquired = await acquireLock(lockFile);

    assert.equal(acquired, true);

    const content = await readFile(lockFile, "utf8");
    assert.equal(content.trim(), String(process.pid));
  });

  await test("proses kedua tidak bisa mengambil lock yang sama", async () => {
    const acquired = await acquireLock(lockFile);

    assert.equal(acquired, false);
  });

  await test("PID pemilik lock bisa dibaca", async () => {
    const pid = await readLockPid(lockFile);

    assert.equal(pid, process.pid);
  });

  await test("releaseLock menghapus file lock dan lock bisa diambil lagi", async () => {
    await releaseLock(lockFile);

    const acquired = await acquireLock(lockFile);
    assert.equal(acquired, true);
  });

  await test("releaseLock pada file yang tidak ada tidak error", async () => {
    await releaseLock(path.join(tmpDir, "tidak-ada.lock"));

    // Tidak melempar error — itu yang diuji.
  });

  await test("file lock rusak (bukan angka) → PID dibaca sebagai null", async () => {
    await writeFile(lockFile, "bukan-pid", "utf8");

    const pid = await readLockPid(lockFile);

    assert.equal(pid, null);
  });

  await rm(tmpDir, { recursive: true, force: true });

  console.log(`\n  ${passed} lulus, ${failed} gagal\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
