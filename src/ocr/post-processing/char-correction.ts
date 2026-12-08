/**
 * Koreksi huruf mirip angka pada token numerik (nomor HP, nominal gaji).
 *
 * KEPUTUSAN DESAIN: konservatif. Lebih baik melewatkan satu koreksi
 * daripada mengubah "SIM B2" jadi "SIM 82" atau "S1" jadi "51".
 * BATAS: token pendek atau hanya 1 angka asli tidak dikoreksi.
 */

const LOOKALIKE: Record<string, string> = {
  O: "0", o: "0", l: "1", I: "1", S: "5", B: "8",
};

const PREFIX       = /^(rp\.?|wa:?|hp:?|telp?:?)/i;
const NUMERIC_BODY = /^[\dOolISB.,\-/+]+$/;
/** Huruf lalu satu angka, seperti B1, B2, S1. Itu kode SIM atau gelar, bukan angka. */
const GRADE_LIKE   = /[A-Za-z]\d(?!\d)/;

function correctToken(token: string): string {
  const prefix = token.match(PREFIX)?.[0] ?? "";
  const body   = token.slice(prefix.length);

  if (!NUMERIC_BODY.test(body)) return token;
  if (GRADE_LIKE.test(body)) return token;

  const digitLike  = body.replace(/[^\dOolISB]/g, "");
  const realDigits = body.replace(/\D/g, "");
  if (digitLike.length < 5 || realDigits.length < 2) return token;

  return prefix + body.replace(/[OolISB]/g, (ch) => LOOKALIKE[ch] ?? ch);
}

export function correctNumericLine(line: string): string {
  return line
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? part : correctToken(part)))
    .join("");
}

export function correctNumericText(text: string): string {
  return text.split("\n").map(correctNumericLine).join("\n");
}