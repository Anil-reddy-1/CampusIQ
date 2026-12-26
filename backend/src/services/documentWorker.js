const { extractPages } = require('./textExtractor');
const { chunkPages } = require('./chunkingService');

// Runs as its own process: see documentParser.js. A failure ends it, which the parent reports.
process.once('message', async ({ buffer, fileType, maxCharacters }) => {
  const pages = await extractPages(Buffer.from(buffer), fileType);
  const characters = pages.reduce((sum, { text }) => sum + text.length, 0);
  process.send(characters > maxCharacters ? { tooLong: true } : { chunks: chunkPages(pages) });
});
// The parent is gone.
process.once('disconnect', () => process.exit());
