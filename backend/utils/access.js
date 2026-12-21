// Central place for "who can see which cases".
//   admin  -> every case
//   lawyer -> cases assigned to them
//   client -> read-only, and ONLY cases that were explicitly linked to their account by accepting
//             an invite (Case.clientUser). The e-mail typed on the case (client.email) is contact
//             information only and never grants access: e-mail addresses are not verified at sign-up.
const caseScope = (user) => {
  if (user.role === 'admin') return {};
  if (user.role === 'client') return { clientUser: user._id };
  return { assignedLawyer: user._id };
};

module.exports = { caseScope };
