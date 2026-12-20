// Keeps Case.nextHearingDate / Case.lastHearingDate in step with the case's hearings.
//
// The dates are always RE-DERIVED from every hearing on the case after any create / update /
// delete, instead of being patched from just the hearing that changed. That is what stops a
// completed / cancelled / adjourned / deleted hearing from leaving a stale date behind.
//
// Rules
//   nextHearingDate  = date of the earliest hearing whose status is 'Scheduled'.
//                      If none remains, it falls back to the `nextDate` the court set on the most
//                      recent non-scheduled hearing (e.g. "adjourned to 5 Feb") but ONLY while that
//                      date is today or later, so it can never be stale. Otherwise it is cleared.
//   lastHearingDate  = date of the latest non-scheduled hearing (Completed / Adjourned / Cancelled).
//                      With no such hearing it is cleared only if it pointed at a hearing that was
//                      just changed or removed; a value set some other way is left alone.

const startOfToday = () => {
const d = new Date();
d.setUTCHours(0, 0, 0, 0);
return d;
};

const time = (value) => {
  if (value === null || value === undefined || value === '') return NaN;
  return new Date(value).getTime();
};

const pickDate = (items, field, pickLatest) => {
  let best = null;
  for (const item of items) {
    const t = time(item[field]);
    if (Number.isNaN(t)) continue;
    if (best === null || (pickLatest ? t > best.t : t < best.t)) best = { t, item };
  }
  return best ? best.item : null;
};

// Pure function: no database access, so it can be unit-tested directly.
//   hearings      - every hearing now on the case: [{ hearingDate, status, nextDate }]
//   current       - the case's current { lastHearingDate }
//   affectedDates - hearingDate values of the hearing(s) just created / changed / removed
const computeCaseHearingDates = (hearings, { current = {}, affectedDates = [], today = startOfToday() } = {}) => {
  const scheduled = hearings.filter((h) => h.status === 'Scheduled');
  const finished = hearings.filter((h) => h.status !== 'Scheduled');

  let nextHearingDate = null;
  const earliestScheduled = pickDate(scheduled, 'hearingDate', false);
  if (earliestScheduled) {
    nextHearingDate = earliestScheduled.hearingDate;
  } else {
    const latestFinished = pickDate(finished, 'hearingDate', true);
    if (latestFinished && time(latestFinished.nextDate) >= today.getTime()) {
      nextHearingDate = latestFinished.nextDate;
    }
  }

  let lastHearingDate;
  const latestFinished = pickDate(finished, 'hearingDate', true);
  if (latestFinished) {
    lastHearingDate = latestFinished.hearingDate;
  } else {
    const currentLast = time(current.lastHearingDate);
    const pointedAtAffected = !Number.isNaN(currentLast) && affectedDates.some((d) => time(d) === currentLast);
    lastHearingDate = pointedAtAffected || Number.isNaN(currentLast) ? null : current.lastHearingDate;
  }

  return { nextHearingDate, lastHearingDate };
};

// Reads the case's hearings, recomputes both dates and saves them on the case.
// Models are required lazily so the pure function above can be tested without mongoose.
const syncCaseHearingDates = async (caseId, affectedDates = []) => {
  const Hearing = require('../models/Hearing');
  const Case = require('../models/Case');

  const [hearings, caseDoc] = await Promise.all([
    Hearing.find({ case: caseId }).select('hearingDate status nextDate').lean(),
    Case.findById(caseId).select('lastHearingDate').lean()
  ]);
  if (!caseDoc) return null;

  const dates = computeCaseHearingDates(hearings, { current: caseDoc, affectedDates });
  await Case.updateOne({ _id: caseId }, { $set: dates });
  return dates;
};

module.exports = { computeCaseHearingDates, syncCaseHearingDates };
