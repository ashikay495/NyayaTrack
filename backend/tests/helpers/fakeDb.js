// An in-memory stand-in for the Mongoose model layer, so the REAL Express app (routes, validators, auth
// middleware, serializers, schemas) can be exercised without a MongoDB server.
//
// It is deliberately small: it understands only the query operators, update operators and aggregation
// stages that NyayaTrack's routes use. It is NOT MongoDB: it cannot prove index, TTL or driver behaviour.
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

const User = require('../../models/User');
const Case = require('../../models/Case');
const Hearing = require('../../models/Hearing');
const CaseInvite = require('../../models/CaseInvite');

const db = { users: [], cases: [], hearings: [], invites: [] };
const reset = () => Object.values(db).forEach((list) => { list.length = 0; });

// ---------- value helpers ----------
const isObjectId = (v) => v && typeof v === 'object' && typeof v.toHexString === 'function';
const norm = (v) => (v instanceof Date ? v.getTime() : isObjectId(v) ? v.toHexString() : v);
const getPath = (obj, path) => path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
const equal = (a, b) => (a == null && b == null) || norm(a) === norm(b); // null matches missing, like MongoDB
const compare = (a, b) => {
  const x = norm(a), y = norm(b);
  if (x == null && y == null) return 0;
  if (x == null) return -1; // MongoDB sorts null/missing before everything else (ascending)
  if (y == null) return 1;
  return x < y ? -1 : x > y ? 1 : 0;
};

const matchValue = (actual, cond) => {
  const isOperatorObject = cond && typeof cond === 'object' && !(cond instanceof Date) && !isObjectId(cond) && !(cond instanceof RegExp);
  if (!isOperatorObject) return equal(actual, cond);
  return Object.entries(cond).every(([op, arg]) => {
    switch (op) {
      case '$ne': return !equal(actual, arg);
      case '$gt': return actual != null && norm(actual) > norm(arg);
      case '$gte': return actual != null && norm(actual) >= norm(arg);
      case '$lt': return actual != null && norm(actual) < norm(arg);
      case '$lte': return actual != null && norm(actual) <= norm(arg);
      case '$in': return arg.some((a) => equal(actual, a));
      case '$regex': return new RegExp(arg, cond.$options || '').test(actual == null ? '' : String(actual));
      case '$options': return true;
      default: throw new Error(`fakeDb: unsupported query operator ${op}`);
    }
  });
};

const matches = (obj, filter) => Object.entries(filter || {}).every(([key, cond]) =>
  key === '$or' ? cond.some((f) => matches(obj, f)) : matchValue(getPath(obj, key), cond));

const sortRows = (rows, spec, get = (r) => r) => {
  if (!spec) return rows;
  const keys = typeof spec === 'string'
    ? spec.split(' ').filter(Boolean).map((k) => (k.startsWith('-') ? [k.slice(1), -1] : [k, 1]))
    : Object.entries(spec);
  return [...rows].sort((a, b) => {
    for (const [key, dir] of keys) {
      const c = compare(getPath(get(a), key), getPath(get(b), key));
      if (c) return c * dir;
    }
    return 0;
  });
};

const project = (obj, select) => {
  if (!select) return obj;
  const fields = select.split(' ').filter(Boolean).filter((f) => !f.startsWith('+'));
  if (!fields.length) return obj;
  if (fields.some((f) => f.startsWith('-'))) {
    const out = { ...obj };
    fields.forEach((f) => delete out[f.slice(1)]);
    return out;
  }
  const out = { _id: obj._id };
  fields.forEach((f) => { if (obj[f] !== undefined) out[f] = obj[f]; });
  return out;
};

// ---------- aggregation (only the stages the routes use) ----------
const evalExpr = (expr, obj) => {
  if (typeof expr === 'string' && expr.startsWith('$')) return getPath(obj, expr.slice(1));
  if (expr && typeof expr === 'object' && expr.$ifNull) {
    const value = evalExpr(expr.$ifNull[0], obj);
    return value == null ? evalExpr(expr.$ifNull[1], obj) : value;
  }
  return expr;
};

const runPipeline = (input, pipeline) => pipeline.reduce((rows, stage) => {
  const [name, arg] = Object.entries(stage)[0];
  switch (name) {
    case '$match': return rows.filter((r) => matches(r, arg));
    case '$addFields': return rows.map((r) => ({ ...r, ...Object.fromEntries(Object.entries(arg).map(([k, e]) => [k, evalExpr(e, r)])) }));
    case '$sort': return sortRows(rows, arg);
    case '$skip': return rows.slice(arg);
    case '$limit': return rows.slice(0, arg);
    case '$project': { const out = rows.map((r) => ({ ...r })); out.forEach((r) => Object.entries(arg).forEach(([k, v]) => { if (v === 0) delete r[k]; })); return out; }
    case '$count': return rows.length ? [{ [arg]: rows.length }] : [];
    case '$group': {
      const groups = new Map();
      rows.forEach((r) => { const id = evalExpr(arg._id, r); groups.set(norm(id), { _id: id, count: (groups.get(norm(id))?.count || 0) + 1 }); });
      return [...groups.values()];
    }
    case '$facet': return [Object.fromEntries(Object.entries(arg).map(([k, p]) => [k, runPipeline(rows, p)]))];
    default: throw new Error(`fakeDb: unsupported aggregation stage ${name}`);
  }
}, input);

// ---------- query objects ----------
class Query {
  constructor(run) { this.run = run; this.o = {}; }
  sort(s) { this.o.sort = s; return this; }
  skip(n) { this.o.skip = n; return this; }
  limit(n) { this.o.limit = n; return this; }
  select(s) { this.o.select = s; return this; }
  lean() { this.o.lean = true; return this; }
  then(resolve, reject) { return Promise.resolve().then(() => this.run(this.o)).then(resolve, reject); }
}

const shape = (doc, o) => {
  if (!doc) return doc;
  const hasProjection = o.select && o.select.split(' ').some((f) => f && !f.startsWith('+'));
  return o.lean || hasProjection ? project(doc.toObject(), o.select) : doc;
};

const finder = (list) => (filter) => new Query((o) => {
  let rows = list.filter((d) => matches(d.toObject(), filter));
  rows = sortRows(rows, o.sort, (d) => d.toObject());
  if (o.skip) rows = rows.slice(o.skip);
  if (o.limit !== undefined) rows = rows.slice(0, o.limit);
  return rows.map((d) => shape(d, o));
});
const oneFinder = (list) => (filter) => new Query((o) => shape(list.find((d) => matches(d.toObject(), filter)) || null, o));

// $set / $unset / $push / plain-field updates, applied to a real Mongoose document.
const applyUpdate = (doc, update) => {
  Object.entries(update).forEach(([key, value]) => {
    if (key === '$set') Object.entries(value).forEach(([p, v]) => doc.set(p, v));
    else if (key === '$unset') Object.keys(value).forEach((p) => doc.set(p, undefined));
    else if (key === '$push') Object.entries(value).forEach(([p, v]) => doc.get(p).push(v));
    else if (key.startsWith('$')) throw new Error(`fakeDb: unsupported update operator ${key}`);
    else doc.set(key, value);
  });
};

const updater = (list) => async (filter, update) => {
  const doc = list.find((d) => matches(d.toObject(), filter));
  if (!doc) return null;
  applyUpdate(doc, update);
  await doc.validate();
  return doc;
};

const originals = [];
const stub = (target, name, fn) => { originals.push([target, name, target[name]]); target[name] = fn; };

const install = () => {
  // Cases
  stub(Case, 'find', finder(db.cases));
  stub(Case, 'findOne', oneFinder(db.cases));
  stub(Case, 'findById', (id) => oneFinder(db.cases)({ _id: id }));
  stub(Case, 'countDocuments', async (filter) => db.cases.filter((d) => matches(d.toObject(), filter)).length);
  stub(Case, 'aggregate', async (pipeline) => runPipeline(db.cases.map((d) => d.toObject()), pipeline));
  stub(Case, 'create', async (data) => { const d = new Case(data); await d.validate(); d.createdAt = d.createdAt || new Date(); db.cases.push(d); return d; });
  stub(Case, 'findOneAndUpdate', updater(db.cases));
  stub(Case, 'findByIdAndUpdate', (id, update) => updater(db.cases)({ _id: id }, update));
  stub(Case, 'updateOne', async (filter, update) => { const d = db.cases.find((x) => matches(x.toObject(), filter)); if (d) applyUpdate(d, update); return { matchedCount: d ? 1 : 0 }; });
  stub(Case, 'findOneAndDelete', async (filter) => { const i = db.cases.findIndex((d) => matches(d.toObject(), filter)); return i < 0 ? null : db.cases.splice(i, 1)[0]; });
  stub(Case.prototype, 'save', async function save() { await this.validate(); return this; });

  // Hearings
  stub(Hearing, 'find', finder(db.hearings));
  stub(Hearing, 'findOne', oneFinder(db.hearings));
  stub(Hearing, 'findById', (id) => oneFinder(db.hearings)({ _id: id }));
  stub(Hearing, 'create', async (data) => { const d = new Hearing(data); await d.validate(); db.hearings.push(d); return d; });
  stub(Hearing, 'deleteMany', async (filter) => { for (let i = db.hearings.length - 1; i >= 0; i -= 1) if (matches(db.hearings[i].toObject(), filter)) db.hearings.splice(i, 1); });
  stub(Hearing.prototype, 'save', async function save() { await this.validate(); return this; });
  stub(Hearing.prototype, 'deleteOne', async function deleteOne() { db.hearings.splice(db.hearings.indexOf(this), 1); });

  // Invites
  stub(CaseInvite, 'create', async (data) => { const d = new CaseInvite(data); await d.validate(); db.invites.push(d); return d; });
  stub(CaseInvite, 'findOneAndUpdate', updater(db.invites));
  stub(CaseInvite, 'deleteMany', async (filter) => { for (let i = db.invites.length - 1; i >= 0; i -= 1) if (matches(db.invites[i].toObject(), filter)) db.invites.splice(i, 1); });

  // Users
  stub(User, 'findById', (id) => oneFinder(db.users)({ _id: id }));
  stub(User, 'findOne', oneFinder(db.users));
  stub(User, 'find', finder(db.users));
  stub(User, 'exists', async (filter) => db.users.find((d) => matches(d.toObject(), filter)) || null);
  stub(User, 'create', async (data) => {
    const d = new User(data);
    await d.validate(); // real schema rules (e.g. password length) run here
    d.password = bcrypt.hashSync(data.password, 4); // the real pre-save hook is skipped; cost 4 keeps tests fast
    db.users.push(d);
    return d;
  });
  stub(User, 'findByIdAndUpdate', updater(db.users));
};

const restore = () => { while (originals.length) { const [t, n, f] = originals.pop(); t[n] = f; } };

// ---------- factories ----------
let counter = 0;
const mkUser = ({ role = 'lawyer', email, name = 'Test User', password = 'Password123', isActive = true } = {}) => {
  counter += 1;
  const u = new User({ name, email: email || `user${counter}@example.com`, role, password: bcrypt.hashSync(password, 4), isActive });
  db.users.push(u);
  return u;
};

const mkCase = ({ lawyer, clientEmail, clientUser, notes = [], nextHearingDate, nextHearingSource, manualNextHearingDate, createdAt, status, title } = {}) => {
  counter += 1;
  const c = new Case({
    caseNumber: `CN-${counter}`, title: title || `Case ${counter}`, caseType: 'Civil', status,
    court: { name: 'District Court' }, petitioner: { name: 'P' }, respondent: { name: 'R' },
    filingDate: new Date('2024-01-01'), assignedLawyer: lawyer._id,
    client: { name: 'Client', email: clientEmail }, clientUser: clientUser && clientUser._id,
    notes, nextHearingDate, nextHearingSource, manualNextHearingDate
  });
  c.createdAt = createdAt || new Date();
  db.cases.push(c);
  return c;
};

module.exports = { db, reset, install, restore, mkUser, mkCase, matches, runPipeline, models: { User, Case, Hearing, CaseInvite } };
