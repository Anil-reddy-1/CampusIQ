const path = require('path');
const { fork } = require('node:child_process');

// Every chunk is a paid embedding call. 500 chunks is roughly 800 full pages of text.
const MAX_CHUNKS = 500;
const MAX_CHARACTERS = 5_000_000;
const TIMEOUT_MS = 60000;
const MAX_HEAP_MB = 512;
const MAX_PARALLEL = 2;

class DocumentTooLongError extends Error {}

let running = 0;
const waiting = [];

async function withSlot(action) {
  if (running >= MAX_PARALLEL) await new Promise((resolve) => waiting.push(resolve));
  else running++;
  try {
    return await action();
  } finally {
    // Hand the slot straight to the next in line, if any.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

function runWorker(buffer, fileType) {
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'documentWorker.js'), [], {
      serialization: 'advanced',
      execArgv: [`--max-old-space-size=${MAX_HEAP_MB}`],
      // The file is untrusted, so its parser gets none of the app's secrets.
      env: Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMPDIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const finish = (settle, value) => {
      clearTimeout(timer);
      settle(value);
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => finish(reject, new Error('Parsing the document took too long')), TIMEOUT_MS);
    child.once('message', (result) => finish(resolve, result));
    child.once('error', (error) => finish(reject, error));
    child.once('exit', (code, signal) => finish(reject, new Error(`The document parser stopped (${signal ?? code})`)));
    child.send({ buffer, fileType, maxCharacters: MAX_CHARACTERS }, (error) => error && finish(reject, error));
  });
}

/**
 * Read a document into chunks, in a separate process with limited memory and time.
 * A small file can unpack to gigabytes, which would otherwise take the whole API down.
 * Not a worker thread: the PDF library's native code crashes Node when its thread is stopped.
 */
async function parseDocument(buffer, fileType) {
  const { chunks, tooLong } = await withSlot(() => runWorker(buffer, fileType));
  if (tooLong || chunks.length > MAX_CHUNKS) throw new DocumentTooLongError('Document is too long');
  return chunks;
}

module.exports = { parseDocument, DocumentTooLongError };
