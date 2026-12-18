// TEST: every student sees their OWN correct belt, grading history and messages (SCRUM-22).
//
//   1. Start the server in another terminal (npm start)
//   2. Run:  npm run test:portal
//      (other server:  set TEST_URL=https://your-app.onrender.com  before running)
//
// For each student it logs in as that student and compares the student portal with what the admin sees:
//   - current belt on My belt = the belt on the admin's Members page
//   - grading history = exactly that student's gradings (none missing, none from anyone else)
//   - every passed grading shows a promotion; failed ones do not
//   - Messages only holds their own emails, and opening another student's message is refused
// Students whose password is not the sample-data one (Student123!) are skipped.

const BASE = (process.env.TEST_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const ADMIN = { email: process.env.TEST_ADMIN_EMAIL || 'admin@shinjukai.test', password: process.env.TEST_ADMIN_PASSWORD || 'Admin123!' };
const STUDENT_PASSWORD = process.env.TEST_STUDENT_PASSWORD || 'Student123!';

async function call(path, token, options = {}) {
  const res = await fetch(BASE + '/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  let body = null;
  try { body = await res.json(); } catch { /* no body */ }
  return { status: res.status, body };
}

async function login(email, password) {
  const r = await call('/auth/login', null, { method: 'POST', body: JSON.stringify({ email, password }) });
  return r.status === 200 ? r.body.token : null;
}

function sameIds(a, b) {
  const x = [...a].sort((p, q) => p - q);
  const y = [...b].sort((p, q) => p - q);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

async function main() {
  console.log(`Testing the student portal at ${BASE}\n`);

  const adminToken = await login(ADMIN.email, ADMIN.password);
  if (!adminToken) throw new Error(`Could not log in as admin (${ADMIN.email}). Is the server running?`);

  // What the admin sees = the expected answers
  const members = (await call('/members', adminToken)).body;
  const gradings = (await call('/gradings', adminToken)).body;
  const emails = (await call('/emails', adminToken)).body || [];   // empty if the email log is not set up
  if (!Array.isArray(members) || !Array.isArray(gradings)) throw new Error('Could not read members or gradings as admin.');

  const gradingsOf = (studentId) => gradings.filter((g) => g.student_id === studentId).map((g) => g.id);
  let passed = 0;
  let skipped = 0;
  const failures = [];
  let someoneElsesMessage = null;   // a message id that belongs to another student, for the "not yours" check

  for (const m of members) {
    const token = await login(m.email, STUDENT_PASSWORD);
    if (!token) { skipped++; continue; }
    const problems = [];

    // My belt
    const belt = await call('/student/belt', token);
    if (belt.status !== 200) {
      problems.push(`My belt returned ${belt.status}`);
    } else {
      const shown = belt.body.current && belt.body.current.name ? belt.body.current.name : null;
      if (shown !== (m.belt || null)) problems.push(`belt shows "${shown}", admin has "${m.belt}"`);

      const historyIds = belt.body.history.map((g) => g.id);
      if (!sameIds(historyIds, gradingsOf(m.id))) {
        problems.push(`history has gradings [${historyIds}], expected [${gradingsOf(m.id)}]`);
      }
      for (const g of belt.body.history) {
        if (g.result === 'pass' && !g.to_belt) problems.push(`passed grading ${g.id} shows no promotion`);
        if (g.result === 'fail' && g.to_belt) problems.push(`failed grading ${g.id} shows a promotion`);
      }
    }

    // Messages: only their own
    const msgs = await call('/student/messages', token);
    if (msgs.status === 200) {
      const mine = emails.filter((e) => e.to_email === m.email && e.status !== 'failed').map((e) => e.id);
      const shownIds = msgs.body.map((x) => x.id);
      const notMine = shownIds.filter((id) => !mine.includes(id));
      if (emails.length && notMine.length) problems.push(`Messages shows emails that are not theirs: [${notMine}]`);

      const other = emails.find((e) => e.to_email !== m.email && e.status !== 'failed');
      if (other) {
        const peek = await call('/student/messages/' + other.id, token);
        if (peek.status !== 404) problems.push(`could open another student's message ${other.id} (got ${peek.status})`);
        someoneElsesMessage = other.id;
      }
    } else if (msgs.status !== 404) {
      problems.push(`Messages returned ${msgs.status}`);
    }

    if (problems.length) failures.push({ student: `${m.name} <${m.email}>`, problems });
    else passed++;
  }

  // A student must not reach the admin's data at all
  const anyStudent = members.find((m) => m.email);
  const studentToken = anyStudent && (await login(anyStudent.email, STUDENT_PASSWORD));
  if (studentToken) {
    for (const path of ['/members', '/gradings', '/emails']) {
      const r = await call(path, studentToken);
      if (r.status !== 401 && r.status !== 403) failures.push({ student: anyStudent.email, problems: [`student could open admin ${path} (got ${r.status})`] });
    }
  }

  const tested = members.length - skipped;
  console.log(`Students tested: ${tested}   passed: ${passed}   failed: ${failures.length}   skipped (other password): ${skipped}`);
  console.log(`Gradings checked: ${gradings.length}   emails checked: ${emails.length}${someoneElsesMessage ? '   (also tried opening other students\' messages)' : ''}`);
  for (const f of failures) {
    console.log(`\nFAIL  ${f.student}`);
    for (const p of f.problems) console.log(`      - ${p}`);
  }
  if (failures.length === 0) console.log('\nAll checks passed.');
  process.exit(failures.length ? 1 : 0);
}

main().catch((err) => {
  console.error('Test could not run:', err.message);
  process.exit(1);
});