/** «067 123 45 67» / «+380671234567» → «+380671234567»; null, якщо номер некоректний */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '38' + d; // 0XX XXX XX XX → 380...
  if (d.length < 11 || d.length > 15) return null;
  return '+' + d;
}
