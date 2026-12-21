const { effectiveNextHearingDate } = require('./hearingSync');

// The ONE place a case becomes an API response. Every route that returns a case (list, detail, stats,
// calendar, create, update, notes, archive, invite accept) goes through here, which is how we guarantee:
//   * clients never receive private notes (only notes with visibleToClient === true, and only
//     {_id, content, addedAt}: not who wrote them);
//   * the frontend keeps reading a plain `nextHearingDate`: internal bookkeeping fields
//     (manualNextHearingDate, nextHearingSource) are folded into it and not exposed.
// Works for Mongoose documents, lean objects and aggregation results.
const serializeCase = (caseLike, user, today) => {
  const obj = typeof caseLike.toJSON === 'function' ? caseLike.toJSON() : { ...caseLike };
  delete obj.__v;

  obj.nextHearingDate = effectiveNextHearingDate(obj, today);
  delete obj.manualNextHearingDate;
  delete obj.nextHearingSource;

  if (user.role === 'client') {
    obj.notes = (obj.notes || [])
      .filter((n) => n.visibleToClient === true) // legacy notes without the flag stay private
      .map((n) => ({ _id: n._id, content: n.content, addedAt: n.addedAt }));
  }
  return obj;
};

module.exports = { serializeCase };
