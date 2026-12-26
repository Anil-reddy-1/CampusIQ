const { PDFParse } = require('pdf-parse');
const mammoth = require('mammoth');
const { parseOffice } = require('officeparser');

async function fromPdf(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const { pages } = await parser.getText();
    return pages.map((p) => ({ page: p.num, text: p.text }));
  } finally {
    await parser.destroy();
  }
}

async function fromDocx(buffer) {
  const { value } = await mammoth.extractRawText({ buffer });
  return [{ page: null, text: value }];
}

const nodeText = (node) =>
  node.children?.length ? node.children.map(nodeText).join(node.type === 'paragraph' ? '' : '\n') : node.text || '';

async function fromPptx(buffer) {
  const ast = await parseOffice(buffer, { fileType: 'pptx' });
  return ast.content.map((node) => ({
    page: node.metadata?.slideNumber ?? null,
    text: nodeText(node),
  }));
}

const EXTRACTORS = {
  pdf: fromPdf,
  docx: fromDocx,
  pptx: fromPptx,
  txt: async (buffer) => [{ page: null, text: buffer.toString('utf-8') }],
};

/**
 * Extract text as pages (PDF pages or slides; a single unnumbered page otherwise).
 * @returns {Promise<{page: number|null, text: string}[]>}
 */
function extractPages(buffer, fileType) {
  const extract = EXTRACTORS[fileType];
  if (!extract) throw new Error(`Unsupported file type: ${fileType}`);
  return extract(buffer);
}

module.exports = { extractPages };
