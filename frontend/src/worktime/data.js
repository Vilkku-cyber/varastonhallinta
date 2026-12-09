import { validateEntry, validateBalanceSettings } from './engine.js';

const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const integer = (value) => Number.isSafeInteger(value) && value >= 0;
const timestamp = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const key = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  !/[.#$\[\]/]/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
export function validateWorktime(worktime) {
  if (worktime == null) return;
  const fail = (message) => {
    throw new Error(`Työaikatietojen rakenne ei ole kelvollinen: ${message}`);
  };
  if (!object(worktime)) fail('työaika');
  for (const field of ['people', 'records'])
    if (worktime[field] != null && !object(worktime[field])) fail(field);
  for (const [uid, person] of Object.entries(worktime.people || {}))
    if (!key(uid) || !object(person) || typeof person.name !== 'string') fail('käyttäjä');
  for (const [uid, record] of Object.entries(worktime.records || {})) {
    if (!key(uid) || !object(record) || !integer(record.revision ?? 0)) fail('työntekijän tiedot');
    for (const field of ['entries', 'history', 'rest'])
      if (record[field] != null && !object(record[field])) fail(field);
    for (const [id, entry] of Object.entries(record.entries || {})) {
      if (!key(id) || !object(entry) || entry.id !== id || !integer(entry.revision ?? 0))
        fail('merkinnän tunniste tai versio');
      if (entry.deleted != null && typeof entry.deleted !== 'boolean') fail('poistomerkintä');
      validateEntry(entry);
    }
    if (record.active != null) {
      const active = record.active;
      if (
        !object(active) ||
        !key(active.id) ||
        !timestamp(active.start) ||
        !integer(active.revision) ||
        !active.revision ||
        (active.breaks != null && !Array.isArray(active.breaks))
      )
        fail('käynnissä oleva vuoro');
      for (const b of active.breaks || [])
        if (
          !object(b) ||
          !timestamp(b.start) ||
          !timestamp(b.end) ||
          Date.parse(b.end) <= Date.parse(b.start) ||
          Date.parse(b.start) < Date.parse(active.start) ||
          typeof b.paid !== 'boolean'
        )
          fail('ajastimen tauko');
      if (
        active.pause &&
        (!timestamp(active.pause.start) ||
          typeof active.pause.paid !== 'boolean' ||
          Date.parse(active.pause.start) < Date.parse(active.start))
      )
        fail('käynnissä oleva tauko');
    }
    if (record.settings != null) validateBalanceSettings(record.settings);
    for (const [id, h] of Object.entries(record.history || {})) {
      if (
        !key(id) ||
        !object(h) ||
        !timestamp(h.at) ||
        !integer(h.revision) ||
        typeof h.actor !== 'string'
      )
        fail('muutoshistoria');
    }
    for (const field of ['reviews', 'allocations'])
      if (record.rest?.[field] != null && !object(record.rest[field])) fail('lepoajat');
    for (const [id, r] of Object.entries(record.rest?.reviews || {})) {
      if (
        !key(id) ||
        !object(r) ||
        typeof r.confirmed !== 'boolean' ||
        typeof r.reason !== 'string' ||
        typeof r.basis !== 'string' ||
        (r.deferralReason != null && typeof r.deferralReason !== 'string') ||
        (r.autoAllocate != null && typeof r.autoAllocate !== 'boolean') ||
        (r.minutes != null && (!Number.isFinite(r.minutes) || r.minutes < 0))
      )
        fail('lepoperuste');
    }
    for (const [id, a] of Object.entries(record.rest?.allocations || {})) {
      if (
        !key(id) ||
        !object(a) ||
        !key(a.debtId) ||
        !timestamp(a.start) ||
        !timestamp(a.end) ||
        !timestamp(a.at) ||
        Date.parse(a.end) <= Date.parse(a.start) ||
        !Number.isFinite(a.minutes) ||
        a.minutes <= 0
      )
        fail('lepokohdistus');
    }
  }
}

// Read-only audit: warnings do not change source entries, balance or approval.
export function inspectWorktime(worktime, now = Date.now()) {
  const issues = [];
  try {
    validateWorktime(worktime);
  } catch (error) {
    issues.push({ code: 'invalid-data', text: error.message });
  }
  let entries = 0;
  for (const [uid, record] of Object.entries(worktime?.records || {})) {
    if (!object(record)) continue;
    const work = Object.values(record.entries || {})
      .filter((e) => e && !e.deleted && e.kind === 'work')
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    entries += work.length;
    if (!worktime.people?.[uid])
      issues.push({ uid, code: 'missing-person', text: 'Työaikoja on ilman käyttäjäprofiilia.' });
    for (let i = 0; i < work.length; i++) {
      const entry = work[i];
      if (Date.parse(entry.end) > now)
        issues.push({
          uid,
          entryId: entry.id,
          code: 'future-entry',
          text: 'Tallennetun merkinnän lopetus on tulevaisuudessa.',
        });
      if (work.slice(0, i).some((e) => Date.parse(e.end) > Date.parse(entry.start)))
        issues.push({
          uid,
          entryId: entry.id,
          code: 'overlap',
          text: 'Työmerkinnät menevät päällekkäin. Tunnit lasketaan molemmista.',
        });
      if (record.active?.id === entry.id)
        issues.push({
          uid,
          entryId: entry.id,
          code: 'active-conflict',
          text: 'Sama tunniste on sekä tallennetussa että käynnissä olevassa vuorossa.',
        });
    }
    if (record.active && now - Date.parse(record.active.start) > 86400000)
      issues.push({
        uid,
        code: 'long-timer',
        text: 'Ajastin on ollut käynnissä yli vuorokauden. Tarkista lopetusaika.',
      });
  }
  return { entries, employees: Object.keys(worktime?.people || {}).length, issues };
}
