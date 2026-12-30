const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { extractPages } = require('../src/services/textExtractor');

const read = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name));

test('PDF text is split by page', async () => {
  const pages = await extractPages(read('slides.pdf'), 'pdf');
  assert.deepEqual(pages.map((p) => p.page), [1, 2]);
  assert.match(pages[0].text, /Paging divides memory/);
  assert.match(pages[1].text, /Semaphores coordinate/);
});

test('PPTX text is split by slide', async () => {
  const pages = (await extractPages(read('deck.pptx'), 'pptx')).filter((p) => p.text.trim());
  assert.deepEqual(pages.map((p) => p.page), [1, 2]);
  assert.match(pages[0].text, /Binary trees\s+Each node has two children\./);
  assert.match(pages[1].text, /Collisions use chaining/);
});

test('DOCX and TXT text is extracted', async () => {
  assert.match((await extractPages(read('notes.docx'), 'docx'))[0].text, /removes redundancy\.\s+Third/);
  assert.match((await extractPages(Buffer.from('plain é'), 'txt'))[0].text, /plain é/);
});
