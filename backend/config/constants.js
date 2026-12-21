module.exports = {
  CASE_TYPES: ['Civil', 'Criminal', 'Family', 'Labour', 'Consumer', 'Revenue', 'Writ', 'PIL', 'Other'],
  CASE_STATUSES: ['Active', 'Pending', 'Disposed', 'Adjourned', 'Stayed', 'Withdrawn', 'Decided'],
  COURT_TYPES: ['Supreme Court', 'High Court', 'District Court', 'Sessions Court', 'Civil Court', 'Consumer Forum', 'Tribunal', 'Other'],
  PRIORITIES: ['High', 'Medium', 'Low'],
  HEARING_PURPOSES: ['Arguments', 'Evidence', 'Judgment', 'Interim Order', 'Framing of Issues', 'Settlement', 'Preliminary Hearing', 'Other'],
  HEARING_STATUSES: ['Scheduled', 'Completed', 'Adjourned', 'Cancelled'],
  // Roles allowed to create / edit / delete cases, hearings and notes. Clients are read-only.
  WRITE_ROLES: ['lawyer', 'admin'],
  // Roles a person may pick when signing up. 'admin' is deliberately absent.
  SELF_REGISTER_ROLES: ['lawyer', 'client'],
  // Client invite links: single use, expire after this many days.
  INVITE_TTL_DAYS: 7,
  // Where Case.nextHearingDate came from at the last sync (see utils/hearingSync.js).
  NEXT_HEARING_SOURCES: ['scheduled', 'hearingNextDate', 'manual'],
  EMAIL_REGEX: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
};
