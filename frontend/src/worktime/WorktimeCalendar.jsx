import React, { useState } from 'react';
import { dateKey, entryMinutes, formatMinutes, formatSignedMinutes, localTime } from './engine.js';
import { monthGrid, shiftMonth } from './calendar.js';

const monthName = (m) =>
  new Intl.DateTimeFormat('fi-FI', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${m}-01T12:00Z`),
  );
const shiftClockTimes = (shifts) =>
  shifts.map(
    (shift) => `${localTime(shift.start).slice(11, 16)}–${localTime(shift.end).slice(11, 16)}`,
  );
export function WorktimeCalendar({
  entries,
  result,
  now,
  active,
  onEdit,
  onCreate,
  disabled = false,
}) {
  const [month, setMonth] = useState(dateKey(now).slice(0, 7));
  const [selected, setSelected] = useState(dateKey(now));
  const calendar = monthGrid(month, entries, result, now, active);
  const chosen = calendar.days.find((d) => d.date === selected);
  return (
    <section className="wt-panel wt-calendar" aria-label="Työaikakalenteri">
      <div className="wt-section-title">
        <div>
          <h2>Työaikakalenteri</h2>
          <p>
            Pitkät päivät, tuntien kertyminen ja tarkistettavat kirjaukset yhdellä silmäyksellä.
          </p>
        </div>
        <div className="wt-actions">
          <button
            type="button"
            aria-label="Edellinen kuukausi"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
          >
            ←
          </button>
          <label>
            Kuukausi
            <input
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
            />
          </label>
          <button
            type="button"
            aria-label="Seuraava kuukausi"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
          >
            →
          </button>
          <button
            type="button"
            onClick={() => {
              setMonth(dateKey(now).slice(0, 7));
              setSelected(dateKey(now));
            }}
          >
            Tämä kuukausi
          </button>
        </div>
      </div>
      <h3>{monthName(month)}</h3>
      <p>
        {formatMinutes(calendar.minutes)} kirjattua työtä · {formatMinutes(calendar.premium)}{' '}
        korotusosia vapaasaldoon · {calendar.missing} arkipäivää ilman kirjausta
      </p>
      <div className="wt-calendar-legend">
        <span>Vihreä: enintään 8 h</span>
        <span>Keltainen: yli 8 h</span>
        <span>Punainen: yli 10 h</span>
        <span>Katkoviiva: arkipäivä ilman kirjausta</span>
      </div>
      <div className="wt-calendar-grid" role="group" aria-label={monthName(month)}>
        {['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su'].map((n) => (
          <span className="wt-calendar-weekday" key={n}>
            {n}
          </span>
        ))}
        {calendar.days.map((day) => (
          <button
            key={day.date}
            type="button"
            aria-pressed={selected === day.date}
            className={`wt-calendar-day wt-calendar-${day.intensity} ${!day.inMonth ? 'wt-calendar-outside' : ''} ${day.today ? 'wt-calendar-today' : ''}`}
            aria-label={`${day.date}, ${day.shifts.length ? shiftClockTimes(day.shifts).join(', ') : day.status}${day.minutes ? `, ${formatMinutes(day.minutes)}` : ''}${day.movement !== null ? `, saldon muutos ${formatSignedMinutes(day.movement)}` : ''}`}
            onClick={() => setSelected(day.date)}
          >
            <span className="wt-calendar-number">
              {Number(day.date.slice(8))}
              {day.today && (
                <span className="wt-calendar-dot" aria-label="Tänään">
                  {' '}
                  ●
                </span>
              )}
            </span>
            <strong>{day.minutes ? formatMinutes(day.minutes) : '—'}</strong>
            {day.shifts.length ? (
              day.shifts.map((shift) => (
                <span className="wt-calendar-shift-time" key={shift.id}>
                  {localTime(shift.start).slice(11, 16)}–{localTime(shift.end).slice(11, 16)}
                </span>
              ))
            ) : (
              <span className="wt-calendar-status">{day.status}</span>
            )}
            {day.movement !== null && <small>Saldo {formatSignedMinutes(day.movement)}</small>}
          </button>
        ))}
      </div>
      {chosen && (
        <div className="wt-calendar-detail" aria-live="polite">
          <h3>
            {chosen.date} · {chosen.status}
          </h3>
          {chosen.missing && (
            <p>
              Kirjaus voi puuttua tai päivä on ollut vapaa. Sovitun laskentatavan mukaan arkipäivän
              vapaa käyttää saldoa. Toteutunut työ lisätään Kirjaa päivä -painikkeesta.
            </p>
          )}
          {chosen.unfinished && (
            <p>
              Vuoro on kesken. Päivää ei veloiteta vapaana eikä keskeneräistä vuoroa lasketa
              lepoajaksi.
            </p>
          )}
          <p>
            Kirjattu työ {formatMinutes(chosen.minutes)}
            {chosen.settled && (
              <>
                {' '}
                · tavoite {formatMinutes(chosen.settled.target)} · korotusosat{' '}
                {formatMinutes(chosen.premium)} · saldon muutos{' '}
                {formatSignedMinutes(chosen.movement)}
              </>
            )}
          </p>
          {chosen.shifts.map((e) => (
            <div className="wt-actions" key={e.id}>
              <p>
                {localTime(e.start).replace('T', ' ')} – {localTime(e.end).replace('T', ' ')} ·{' '}
                {formatMinutes(entryMinutes(e))}
                {e.note && ` · ${e.note}`}
              </p>
              <button type="button" disabled={disabled} onClick={() => onEdit(e)}>
                Muokkaa merkintää
              </button>
            </div>
          ))}
          <button type="button" disabled={disabled} onClick={() => onCreate(chosen.date)}>
            Kirjaa päivä {chosen.date}
          </button>
        </div>
      )}
    </section>
  );
}
