// Approximation: 1 token is about 0.75 words.
const WORDS_PER_TOKEN = 0.75;
const MIN_WORDS = 500 * WORDS_PER_TOKEN;
const MAX_WORDS = 800 * WORDS_PER_TOKEN;
const OVERLAP_WORDS = 100 * WORDS_PER_TOKEN;

function countTokens(text) {
  return Math.ceil(text.split(/\s+/).filter(Boolean).length / WORDS_PER_TOKEN);
}

/**
 * Split pages into chunks of 500-800 tokens with a 100-token overlap, ending
 * at a sentence when one falls in that range. The last chunk may be shorter.
 * @param {{page: number|null, text: string}[]} pages
 */
function chunkPages(pages) {
  const words = pages.flatMap(({ page, text }) =>
    text.split(/\s+/).filter(Boolean).map((word) => ({ word, page }))
  );

  const chunks = [];
  let start = 0;
  while (start < words.length) {
    let end = Math.min(start + MAX_WORDS, words.length);
    if (end < words.length) {
      for (let i = end; i >= start + MIN_WORDS; i--) {
        if (/[.!?]["')\]]?$/.test(words[i - 1].word)) {
          end = i;
          break;
        }
      }
    }

    const content = words.slice(start, end).map((w) => w.word).join(' ');
    chunks.push({ content, tokenCount: countTokens(content), pageReference: words[start].page });

    if (end === words.length) break;
    start = end - OVERLAP_WORDS;
  }
  return chunks;
}

module.exports = { chunkPages, countTokens };
