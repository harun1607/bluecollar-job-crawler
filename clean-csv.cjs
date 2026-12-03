/**
 * clean-csv.js
 *
 * Membersihkan file CSV supaya aman di-import ke PostgreSQL via \copy.
 * - Menghapus emoji dan simbol unicode "tinggi" (supplementary plane, dsb)
 *   yang sering jadi penyebab error encoding kalau datanya sempat ter-corrupt.
 * - Menghapus karakter kontrol yang tidak valid di CSV/text biasa.
 * - Memastikan file ditulis ulang sebagai UTF-8 murni, tanpa BOM.
 *
 * Cara pakai:
 *   node clean-csv.js <file-input.csv> <file-output.csv>
 *
 * Contoh:
 *   node clean-csv.js "data/output/jobs-20261130.csv" "data/output/jobs-20261130-clean.csv"
 */

const fs = require('fs');
const path = require('path');

const [, , inputPath, outputPathArg] = process.argv;

if (!inputPath) {
  console.error('Pemakaian: node clean-csv.js <file-input.csv> [file-output.csv]');
  process.exit(1);
}

const resolvedInput = path.resolve(inputPath);

if (!fs.existsSync(resolvedInput)) {
  console.error(`File tidak ditemukan: ${resolvedInput}`);
  process.exit(1);
}

const outputPath = outputPathArg
  ? path.resolve(outputPathArg)
  : resolvedInput.replace(/\.csv$/i, '-clean.csv');

// Baca sebagai buffer dulu, bukan langsung string, supaya kita bisa
// menangani byte-byte yang tidak valid tanpa Node melempar error duluan.
const buffer = fs.readFileSync(resolvedInput);

// Decode dengan opsi 'fatal: false' supaya byte yang tidak valid
// diganti dengan replacement character (U+FFFD) alih-alih bikin crash.
const decoder = new TextDecoder('utf-8', { fatal: false });
let text = decoder.decode(buffer);

// Hilangkan BOM kalau ada di awal file.
text = text.replace(/^\uFEFF/, '');

let removedEmoji = 0;
let removedControl = 0;
let removedReplacementChar = 0;

// 1. Hapus emoji & simbol di luar Basic Multilingual Plane (termasuk 📍 dkk).
//    Range ini mencakup emoji, simbol misc, dingbats, dsb.
text = text.replace(
  /[\u{1F000}-\u{1FFFF}\u{2190}-\u{21FF}\u{2300}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu,
  () => {
    removedEmoji++;
    return '';
  }
);

// 2. Hapus karakter replacement (U+FFFD) hasil decode byte yang tidak valid.
text = text.replace(/\uFFFD/g, () => {
  removedReplacementChar++;
  return '';
});

// 3. Hapus karakter kontrol selain newline (\n), carriage return (\r), dan tab (\t),
//    karena karakter kontrol lain bisa bikin masalah juga di beberapa importer.
text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, () => {
  removedControl++;
  return '';
});

// Tulis ulang sebagai UTF-8 murni tanpa BOM.
fs.writeFileSync(outputPath, text, { encoding: 'utf8' });

console.log('Selesai membersihkan CSV.');
console.log(`  Input  : ${resolvedInput}`);
console.log(`  Output : ${outputPath}`);
console.log(`  Emoji/simbol dihapus       : ${removedEmoji}`);
console.log(`  Byte tidak valid dihapus   : ${removedReplacementChar}`);
console.log(`  Karakter kontrol dihapus   : ${removedControl}`);