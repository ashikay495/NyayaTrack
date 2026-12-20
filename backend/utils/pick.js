const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);

// Whitelist helper. `spec` mirrors the shape of the allowed body:
//   { title: true, court: { name: true, type: true } }
// Anything not listed (role, assignedLawyer, isArchived, ...) is dropped, which stops mass-assignment.
const pick = (source, spec) => {
  const out = {};
  if (!isPlainObject(source)) return out;
  for (const [key, rule] of Object.entries(spec)) {
    if (!Object.prototype.hasOwnProperty.call(source, key) || source[key] === undefined) continue;
    out[key] = rule === true ? source[key] : pick(source[key], rule);
  }
  return out;
};

// { court: { name: 'x' } } -> { 'court.name': 'x' } so partial updates merge instead of replacing subdocuments.
const flatten = (obj, prefix = '', out = {}) => {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(value)) flatten(value, path, out);
    else out[path] = value;
  }
  return out;
};

module.exports = { pick, flatten };
