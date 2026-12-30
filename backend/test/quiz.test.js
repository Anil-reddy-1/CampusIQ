const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers/app');

const quiz = (n = 5, extra = {}) => ({
  title: 'Paging Quiz', subject: 'Operating Systems',
  questions: Array.from({ length: n }, (_, i) => ({
    question: `Q${i}?`, options: [`right${i}`, `a${i}`, `b${i}`, `c${i}`], correct_answer: 0, explanation: `because ${i}`,
  })),
  ...extra,
});
let alice; let docId; let prompts;
const generate = (body, token = 'alice') => h.call('POST', '/quizzes/generate', token, { difficulty: 'easy', questionCount: 5, ...body });
const respond = (...replies) => {
  prompts = [];
  h.gemini.generateStudyContent = async (p) => { prompts.push(p); return structuredClone(replies[Math.min(prompts.length, replies.length) - 1]); };
};
/** Answer `correct` questions correctly and the rest wrongly. */
async function answers(id, correct) {
  const { rows } = await h.query('SELECT questions FROM quizzes WHERE id=$1', [id]);
  return rows[0].questions.map((q, i) => ({ questionId: q.id, selectedAnswer: i < correct ? q.correctAnswer : (q.correctAnswer + 1) % 4 }));
}
async function take(correct, body = {}) {
  const { id } = (await generate({ documentId: docId, ...body })).body.data;
  return h.call('POST', `/quizzes/${id}/submit`, 'alice', { answers: await answers(id, correct) });
}
const weak = async () => (await h.call('GET', '/analytics/weak-topics', 'alice')).body.data;

before(async () => {
  await h.start();
  alice = await h.addUser('alice'); await h.addUser('bob'); await h.addUser('boss', { role: 'admin' });
  docId = await h.addDocument('alice', 'Paging divides memory into frames.');
});
after(h.stop);
beforeEach(async () => {
  await h.query('DELETE FROM quizzes'); await h.query('DELETE FROM weak_topics'); await h.query('DELETE FROM result_records');
  respond(quiz());
});

test('generates from a document without revealing the answers', async () => {
  const r = await generate({ documentId: docId });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.data.questions.length, 5);
  assert.equal(r.body.data.subject, 'Operating Systems');
  assert.match(prompts[0], /Paging divides memory/);
  const got = await h.call('GET', `/quizzes/${r.body.data.id}`, 'alice');
  for (const body of [r.body, got.body]) assert.doesNotMatch(JSON.stringify(body), /correctAnswer|because/);
});

test('options are shuffled but the right one stays right', async () => {
  respond(quiz(10));
  const { id } = (await generate({ documentId: docId, questionCount: 10 })).body.data;
  const { questions } = (await h.query('SELECT questions FROM quizzes WHERE id=$1', [id])).rows[0];
  questions.forEach((q, i) => assert.equal(q.options[q.correctAnswer], `right${i}`));
  assert.ok(new Set(questions.map((q) => q.correctAnswer)).size > 1);
});

test('generates from a topic, using the subject the student gives', async () => {
  const r = await generate({ topic: 'paging', subject: 'My OS' });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.subject, 'My OS');
  assert.match(prompts[0], /paging/);
});

test('retries invalid model output once, then gives up without saving', async () => {
  const dup = quiz(); dup.questions[0].options = ['x', 'X ', 'y', 'z'];
  respond(dup, quiz());
  assert.equal((await generate({ documentId: docId })).status, 201);
  assert.equal(prompts.length, 2);
  await h.query('DELETE FROM quizzes');
  respond(quiz(3));
  assert.equal((await generate({ documentId: docId })).status, 503);
  assert.equal(prompts.length, 2);
  assert.equal((await h.query('SELECT 1 FROM quizzes')).rowCount, 0);
});

test('explains when the materials cannot support the request', async () => {
  respond({ not_covered: true });
  assert.equal((await generate({ topic: 'cooking' })).body.error.code, 'TOPIC_NOT_COVERED');
  assert.equal((await generate({ topic: 'paging' }, 'bob')).body.error.code, 'NO_MATERIALS');
});

test('rejects bad requests and other students', async () => {
  for (const b of [{}, { topic: 'x', difficulty: 'evil' }, { topic: 'x', questionCount: 11 }, { topic: 'x', questionCount: 4 }]) {
    assert.equal((await generate(b)).status, 400);
  }
  assert.equal((await generate({ documentId: docId }, 'bob')).status, 404);
  assert.equal((await generate({ documentId: docId }, 'boss')).status, 403);
  const { id } = (await generate({ documentId: docId })).body.data;
  assert.equal((await h.call('GET', `/quizzes/${id}`, 'bob')).status, 404);
  assert.equal((await h.call('POST', `/quizzes/${id}/submit`, 'bob', { answers: [] })).status, 404);
});

test('scores a submission, explains it, and accepts it only once', async () => {
  const { id } = (await generate({ documentId: docId })).body.data;
  const all = await answers(id, 3);
  const bad = [[{ questionId: 'nope', selectedAnswer: 0 }], [all[0], all[0]], [{ ...all[0], selectedAnswer: 4 }]];
  for (const b of bad) assert.equal((await h.call('POST', `/quizzes/${id}/submit`, 'alice', { answers: b })).status, 400);

  const submit = () => h.call('POST', `/quizzes/${id}/submit`, 'alice', { answers: all.slice(0, 4) }); // last left blank
  const both = await Promise.all([submit(), submit()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const { data } = both.find((r) => r.status === 200).body;
  assert.equal(data.score, 3); assert.equal(data.totalQuestions, 5); assert.equal(data.percentage, 60);
  assert.deepEqual(data.results.map((r) => r.isCorrect), [true, true, true, false, false]);
  assert.equal(data.results[4].selectedAnswer, null);
  assert.equal(data.results[0].explanation, 'because 0');

  const got = (await h.call('GET', `/quizzes/${id}`, 'alice')).body.data;
  assert.equal(got.status, 'completed');
  assert.equal(got.results.length, 5);
  const list = (await h.call('GET', '/quizzes', 'alice')).body.data;
  assert.deepEqual([list[0].percentage, list[0].questionCount, list[0].status], [60, 5, 'completed']);
  assert.equal(list[0].questions, undefined);
});

test('a subject becomes weak after three poor quizzes and recovers', async () => {
  await take(1); await take(2);
  assert.deepEqual(await weak(), []);
  const third = await take(1, { subject: ' operating systems ' });
  assert.equal(third.body.data.weakTopics.length, 1);
  let [w] = await weak();
  assert.equal(w.source, 'quiz');
  assert.equal(w.severity, 'high');
  assert.equal(w.quizAccuracy, 26.67);
  for (let i = 0; i < 4; i++) await take(5);
  [w] = await weak();
  assert.equal(w, undefined);
});

test('poor marks flag a subject, and good marks do not hide poor quizzes', async () => {
  h.gemini.extractData = async () => ({ confidence: 'high', exam_label: 'S1', subjects: [{ subject_name: 'x', marks_obtained: 1, max_marks: 2 }] });
  const up = await h.call('POST', '/extraction/upload', 'alice', h.form(h.PNG, 'image/png', 'a.png', { documentType: 'result' }));
  const { id } = up.body.data;
  await h.until(async () => (await h.call('GET', `/extraction/${id}`, 'alice')).body.data.status === 'needs_review');
  const subjects = [['DBMS', 19, 50], ['Maths', 25, 50], ['Operating Systems', 50, 50]]
    .map(([subject_name, marks_obtained, max_marks]) => ({ subject_name, marks_obtained, max_marks }));
  assert.equal((await h.call('POST', `/extraction/${id}/confirm`, 'alice', { exam_label: 'S1', subjects })).status, 200);
  assert.deepEqual((await weak()).map((w) => [w.subject, w.severity, w.source]), [['DBMS', 'high', 'result']]);

  for (let i = 0; i < 3; i++) await take(2);
  const os = (await weak()).find((w) => w.subject === 'Operating Systems');
  assert.deepEqual([os.source, os.severity, os.quizAccuracy, os.resultPercentage], ['combined', 'low', 40, 100]);
  assert.deepEqual((await h.call('GET', '/analytics/weak-topics', 'bob')).body.data, []);
});

test('chat can read quiz history and weak topics', async () => {
  for (let i = 0; i < 3; i++) await take(1);
  const seen = [];
  h.gemini.generateChatTurn = async ({ contents }) => {
    seen.push(JSON.stringify(contents));
    const name = ['get_quiz_history', 'get_weak_topics'][seen.length - 1];
    return { role: 'model', parts: [name ? { functionCall: { name, args: {} } } : { text: 'ok' }] };
  };
  assert.equal((await h.call('POST', '/chat/message', 'alice', { message: 'How am I doing?' })).status, 200);
  assert.match(seen[1], /Paging Quiz/);
  assert.match(seen[2], /"severity":"high"/);
});

test('deleting the source document keeps the quiz', async () => {
  const other = await h.addDocument('alice', 'Deadlock needs four conditions.', 'd.txt');
  const { id } = (await generate({ documentId: other })).body.data;
  assert.equal((await h.call('DELETE', `/documents/${other}`, 'alice')).status, 200);
  assert.equal((await h.call('GET', `/quizzes/${id}`, 'alice')).status, 200);
  assert.ok(alice);
});

test('offers the subjects of earlier quizzes, so a course keeps one name', async () => {
  await generate({ documentId: docId, subject: 'CS204 Operating Systems' });
  await generate({ documentId: docId });
  assert.match(prompts[1], /CS204 Operating Systems/);
});
