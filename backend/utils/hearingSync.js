// Keeps Case.nextHearingDate / Case.lastHearingDate in step with the case's hearings, WITHOUT ever
// destroying what a person typed into the case form.
//
// The dates are always RE-DERIVED from every hearing on the case after any create / update / delete
// (never patched from just the hearing that changed), so completed / cancelled / adjourned / deleted
// hearings cannot leave a stale date behind.
//
//   nextHearingDate  (what the API returns) is the first of:
//     1. the earliest hearing whose status is 'Scheduled'                  source 'scheduled'
//     2. the `nextDate` on the most recent finished hearing, if today+      source 'hearingNextDate'
//     3. manualNextHearingDate (typed on the case form), if today or later  source 'manual'
//     4. null
//   manualNextHearingDate is stored separately and is never modified by hearing changes, so deleting
//   the hearing that overrode it brings it back. Past manual / nextDate values are never returned.
//
//   lastHearingDate  = date of the latest non-scheduled hearing (Completed / Adjourned / Cancelled).
//                      With no such hearing it is cleared only if it pointed at a hearing that was just
//                      changed or removed; a value set some other way is left alone.

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const time = (value) => {
  if (value === null || value === undefined || value === '') return NaN;
  return new Date(value).getTime();
};

// NaN (missing / invalid) is never "today or later".
const onOrAfter = (value, today) => time(value) >= today.getTime();

const utcDay = (value) => new Date(value).toISOString().slice(0, 10);

const pickDate = (items, field, pickLatest) => {
  let best = null;
  for (const item of items) {
    const t = time(item[field]);
    if (Number.isNaN(t)) continue;
    if (best === null || (pickLatest ? t > best.t : t < best.t)) best = { t, item };
  }
  return best ? best.item : null;
};

// Cases saved before manualNextHearingDate existed keep whatever a person typed in nextHearingDate.
// Such a legacy value (a date but no source, no manual copy yet) that NO hearing explains was typed by
// a person, so it is adopted as the manual date the first time the case is synced instead of erased.
const isUnexplainedLegacyDate = (current, hearings) => {
  if (current.manualNextHearingDate || current.nextHearingSource || !current.nextHearingDate) return false;
  const day = utcDay(current.nextHearingDate);
  return !hearings.some((h) =>
    (h.hearingDate && utcDay(h.hearingDate) === day) || (h.nextDate && utcDay(h.nextDate) === day));
};

// Pure function: no database access, so it can be unit-tested directly.
//   hearings      - every hearing now on the case: [{ hearingDate, status, nextDate }]
//   current       - the case's stored { lastHearingDate, nextHearingDate, nextHearingSource, manualNextHearingDate }
//   affectedDates - hearingDate values of the hearing(s) just created / changed / removed
const computeCaseHearingDates = (hearings, { current = {}, affectedDates = [], today = startOfToday() } = {}) => {
  const scheduled = hearings.filter((h) => h.status === 'Scheduled');
  const finished = hearings.filter((h) => h.status !== 'Scheduled');
  const latestFinished = pickDate(finished, 'hearingDate', true);

  let manual = current.manualNextHearingDate || null;
  const adoptedManual = isUnexplainedLegacyDate(current, hearings);
  if (adoptedManual) manual = current.nextHearingDate;

  let nextHearingDate = null;
  let nextHearingSource = null;
  const earliestScheduled = pickDate(scheduled, 'hearingDate', false);
  if (earliestScheduled) {
    nextHearingDate = earliestScheduled.hearingDate;
    nextHearingSource = 'scheduled';
  } else if (latestFinished && onOrAfter(latestFinished.nextDate, today)) {
    nextHearingDate = latestFinished.nextDate;
    nextHearingSource = 'hearingNextDate';
  } else if (onOrAfter(manual, today)) {
    nextHearingDate = manual;
    nextHearingSource = 'manual';
  }

  let lastHearingDate;
  if (latestFinished) {
    lastHearingDate = latestFinished.hearingDate;
  } else {
    const currentLast = time(current.lastHearingDate);
    const pointedAtAffected = !Number.isNaN(currentLast) && affectedDates.some((d) => time(d) === currentLast);
    lastHearingDate = pointedAtAffected || Number.isNaN(currentLast) ? null : current.lastHearingDate;
  }

  const result = { nextHearingDate, nextHearingSource, lastHearingDate };
  if (adoptedManual) result.manualNextHearingDate = manual;
  return result;
};

// Read-time guard for the two fallbacks that only count "if today or later". A value that was valid when
// it was saved can expire afterwards, so every API response passes through this before it is returned.
// Scheduled hearings never expire here: an overdue Scheduled hearing is still the next one until it is
// completed, cancelled or adjourned. Legacy rows without a source are returned unchanged.
const effectiveNextHearingDate = (caseLike, today = startOfToday()) => {
  const { nextHearingDate, nextHearingSource, manualNextHearingDate } = caseLike;
  if (!nextHearingDate) return null;
  const expirable = nextHearingSource === 'hearingNextDate' || nextHearingSource === 'manual';
  if (expirable && !onOrAfter(nextHearingDate, today)) {
    return nextHearingSource === 'hearingNextDate' && onOrAfter(manualNextHearingDate, today)
      ? manualNextHearingDate
      : null;
  }
  return nextHearingDate;
};

// The case form still sends/receives a plain `nextHearingDate`. Turn what it sent into a change to the
// stored manual date. The form is pre-filled with the value the API returned, so a date identical to
// what is currently returned is just the form echoing it back, not something the person typed.
//   '' / null  -> clear the manual date
//   same day as the currently returned date -> unchanged
//   anything else -> becomes the new manual date
const interpretFormNextDate = (incoming, currentlyReturned) => {
  if (incoming === '' || incoming === null) return { changed: true, value: null };
  const parsed = new Date(incoming);
  if (Number.isNaN(parsed.getTime())) return { changed: false };
  if (currentlyReturned && utcDay(currentlyReturned) === utcDay(parsed)) return { changed: false };
  return { changed: true, value: parsed };
};

// Reads the case's hearings, recomputes the dates and saves them on the case.
// Models are required lazily so the pure functions above can be tested without mongoose.
const syncCaseHearingDates = async (caseId, affectedDates = []) => {
  const Hearing = require('../models/Hearing');
  const Case = require('../models/Case');

  const [hearings, caseDoc] = await Promise.all([
    Hearing.find({ case: caseId }).select('hearingDate status nextDate').lean(),
    Case.findById(caseId).select('lastHearingDate nextHearingDate nextHearingSource manualNextHearingDate').lean()
  ]);
  if (!caseDoc) return null;

  const dates = computeCaseHearingDates(hearings, { current: caseDoc, affectedDates });
  await Case.updateOne({ _id: caseId }, { $set: dates });
  return dates;
};

module.exports = {
  computeCaseHearingDates,
  effectiveNextHearingDate,
  interpretFormNextDate,
  syncCaseHearingDates
};
