import { addDays, dateKey, toInstant, weekKey } from './engine.js';

export function monthGrid(month, entries, result, now = Date.now(), active = null) {
  if (!/^\d{4}-\d{2}$/.test(month) || Number(month.slice(5)) < 1 || Number(month.slice(5)) > 12)
    throw new Error('Virheellinen kalenterikuukausi.');
  const first = `${month}-01`,
    start = weekKey(first);
  const next = new Date(`${first}T12:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = addDays(next.toISOString().slice(0, 10), -1);
  const end = addDays(weekKey(last), 6),
    today = dateKey(now);
  const rows = new Map(result.balance.rows.map((r) => [r.date, r]));
  const visible = entries.filter((e) => !e.deleted);
  const workDays = result.balance.settings.workDays;
  const days = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const from = Date.parse(toInstant(`${date}T00:00`));
    const until = Date.parse(toInstant(`${addDays(date, 1)}T00:00`));
    const shifts = visible.filter(
      (e) => e.kind !== 'off' && Date.parse(e.start) < until && Date.parse(e.end) > from,
    );
    const running = !!active && Date.parse(active.start) < until && now > from;
    const unfinished = running || shifts.some((e) => Date.parse(e.end) > now);
    const scheduled = workDays.includes(new Date(`${date}T12:00Z`).getUTCDay());
    const tracked = !!result.balance.startDate && date >= result.balance.startDate;
    const explicitOff = visible.some((e) => e.kind === 'off' && e.date === date);
    const missing =
      tracked && date < today && scheduled && !explicitOff && !shifts.length && !running;
    const status =
      date > today && shifts.length
        ? 'Tuleva kirjaus'
        : unfinished
          ? 'Kesken'
          : shifts.length
            ? 'Merkityt työvuorot'
            : !tracked
              ? 'Ei seurannassa'
              : date > today
                ? 'Tuleva päivä'
                : missing
                  ? 'Ei kirjausta'
                  : explicitOff
                    ? 'Merkitty vapaaksi'
                    : scheduled
                      ? 'Ei vielä kirjausta'
                      : 'Vapaa';
    const minutes = result.days[date]?.minutes || 0;
    const settled = rows.get(date);
    days.push({
      date,
      inMonth: date.slice(0, 7) === month,
      today: date === today,
      scheduled,
      missing,
      running,
      unfinished,
      status,
      minutes,
      shifts,
      settled,
      premium: settled?.premium || 0,
      movement: settled ? settled.extra + settled.premium - settled.used : null,
      intensity:
        minutes > 600
          ? 'high'
          : minutes > 480
            ? 'medium'
            : minutes > 0
              ? 'normal'
              : missing
                ? 'missing'
                : 'empty',
    });
  }
  const inMonth = days.filter((d) => d.inMonth);
  return {
    days,
    missing: inMonth.filter((d) => d.missing).length,
    minutes: inMonth
      .filter((d) => !d.unfinished && d.date <= today)
      .reduce((sum, d) => sum + d.minutes, 0),
    premium: inMonth.reduce((sum, d) => sum + d.premium, 0),
  };
}

export function shiftMonth(month, offset) {
  const d = new Date(`${month}-01T12:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}
