/**
 * Script satu kali untuk generate TELEGRAM_SESSION.
 * Jalankan: npx tsx src/session-generator.ts
 * Lalu copy output ke .env → TELEGRAM_SESSION=...
 *
 * JANGAN di-commit file ini jika sudah ada session di dalamnya.
 * Session yang sudah di-generate cukup di .env saja.
 */

import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import * as readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const rl = readline.createInterface({ input, output });

const apiId   = parseInt(await rl.question("Masukkan API ID   : "), 10);
const apiHash = await rl.question("Masukkan API Hash : ");

const client = new TelegramClient(new StringSession(""), apiId, apiHash, {
  connectionRetries: 3,
});

await client.start({
  phoneNumber: async () => rl.question("Nomor HP (format: +6281xxx) : "),
  password:    async () => rl.question("Password 2FA (kosongkan jika tidak ada): "),
  phoneCode:   async () => rl.question("Kode OTP dari Telegram : "),
  onError:     (err) => console.error("Error:", err),
});

const session = client.session.save() as unknown as string;

console.log("\n✅ Session berhasil di-generate.");
console.log("Tambahkan baris ini ke file .env kamu:\n");
console.log(`TELEGRAM_SESSION=${session}`);
console.log("\nJangan di-commit ke Git.");

await client.disconnect();
rl.close();