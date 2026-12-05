// Робота з часовими поясами без сторонніх бібліотек.
// Усі дати в базі — UTC; графіки — локальний час бізнесу (напр. Europe/Kyiv).

function tzOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Локальні дата ("2026-12-08") + час ("09:30") у поясі tz → момент у UTC */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = tzOffsetMs(new Date(guess), tz);
  let ts = guess - off1;
  const off2 = tzOffsetMs(new Date(ts), tz); // уточнення на межі переходу на літній/зимовий час
  if (off2 !== off1) ts = guess - off2;
  return new Date(ts);
}

/** День тижня локальної дати: 1 = пн ... 7 = нд */
export function isoWeekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Сьогоднішня дата ("YYYY-MM-DD") у поясі tz */
export function todayIn(tz: string, from = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(from);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** «пн, 8 грудня о 09:30» */
export function formatUk(date: Date | string, tz: string): string {
  const dt = typeof date === 'string' ? new Date(date) : date;
  const day = new Intl.DateTimeFormat('uk-UA', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'long' }).format(dt);
  const time = new Intl.DateTimeFormat('uk-UA', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(dt);
  return `${day} о ${time}`;
}
