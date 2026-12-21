// MongoDB sorts a missing/null date FIRST in ascending order, so `sort({ nextHearingDate: 1 })` put cases
// with no hearing above the soonest hearing. Sorting on a computed key that replaces "no date" with a date
// far in the future puts them last, while keeping the secondary order stable (newest created first, then _id)
// so pagination never repeats or skips a case between pages.
const NO_NEXT_HEARING = new Date('9999-12-31T23:59:59.999Z');

const buildCaseListPipeline = (filter, page, limit) => [
  { $match: filter },
  { $addFields: { _nextHearingSortKey: { $ifNull: ['$nextHearingDate', NO_NEXT_HEARING] } } },
  { $sort: { _nextHearingSortKey: 1, createdAt: -1, _id: -1 } },
  { $skip: (page - 1) * limit },
  { $limit: limit },
  { $project: { _nextHearingSortKey: 0 } }
];

module.exports = { buildCaseListPipeline, NO_NEXT_HEARING };
