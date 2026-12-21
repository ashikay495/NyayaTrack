// Minimal test runner: test(name, fn) / skip(name, reason) / run(title). No dependencies.
const tests = [];

const test = (name, fn) => tests.push({ name, fn });
const skip = (name, reason) => tests.push({ name, skipReason: reason });

const run = async (title) => {
  console.log(title);
  let pass = 0, fail = 0, skipped = 0;
  for (const t of tests) {
    if (t.skipReason) { skipped += 1; console.log(`  skip  ${t.name}  [${t.skipReason}]`); continue; }
    try { await t.fn(); pass += 1; console.log(`  ok    ${t.name}`); }
    catch (err) { fail += 1; console.log(`  FAIL  ${t.name}\n        ${String(err.message).split('\n').join('\n        ')}`); }
  }
  console.log(`\n${title}: ${pass} passed, ${fail} failed, ${skipped} skipped`);
  process.exit(fail ? 1 : 0);
};

module.exports = { test, skip, run };
