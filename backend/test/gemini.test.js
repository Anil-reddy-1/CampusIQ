const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.LOG_LEVEL = 'silent';
process.env.GEMINI_API_KEY = 'test';
process.env.GEMINI_MODEL = 'primary';
process.env.GEMINI_FALLBACK_MODEL = 'backup';
const gemini = require('../src/config/gemini');

let asked;
function respond(byModel) {
  asked = [];
  global.fetch = async (url) => {
    const model = /models\/([^:]+):/.exec(String(url))[1];
    asked.push(model);
    const { status = 200, text } = byModel[model];
    const body = status === 200 ? { candidates: [{ content: { role: 'model', parts: [{ text }] } }] } : { error: { message: 'x' } };
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
}
const file = { buffer: Buffer.from('x'), mimeType: 'image/png' };

test('an overloaded model falls back to the backup', async () => {
  respond({ primary: { status: 503 }, backup: { text: '{"type":"result","confidence":0.9}' } });
  assert.deepEqual(await gemini.classifyDocument(file), { type: 'result', confidence: 0.9 });
  assert.deepEqual(asked, ['primary', 'backup']);
});

test('a bad request is not retried', async () => {
  respond({ primary: { status: 400 }, backup: { text: '{}' } });
  await assert.rejects(gemini.extractData(file, 'result'));
  assert.deepEqual(asked, ['primary']);
});

test('chat falls back too, and fails when every model is down', async () => {
  const turn = () => gemini.generateChatTurn({ systemInstruction: 's', contents: [{ role: 'user', parts: [{ text: 'q' }] }], tools: [] });
  respond({ primary: { status: 429 }, backup: { text: 'hi' } });
  assert.equal((await turn()).parts[0].text, 'hi');
  respond({ primary: { status: 503 }, backup: { status: 503 } });
  await assert.rejects(turn());
});
