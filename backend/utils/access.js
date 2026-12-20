// Central place for "who can see which cases".
//   admin  -> every case
//   lawyer -> cases assigned to them
//   client -> read-only, cases where client.email matches their login email
const caseScope = (user) => {
  if (user.role === 'admin') return {};
  if (user.role === 'client') return { 'client.email': user.email };
  return { assignedLawyer: user._id };
};

module.exports = { caseScope };
