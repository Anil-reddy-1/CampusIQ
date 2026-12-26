const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { AppError, BadRequestError } = require('../utils/error');

const uploadDir = path.join(__dirname, '../../uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const MB = 1024 * 1024;
const isZip = (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
const isPdf = (b) => b.subarray(0, 1024).includes('%PDF-');

// Accepted formats: the content must match the declared type, not just the name.
const FORMATS = {
  'image/jpeg': { ext: 'jpg', maxMb: 10, matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', maxMb: 10, matches: (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) },
  'application/pdf': { ext: 'pdf', maxMb: 25, matches: isPdf },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': { ext: 'pptx', maxMb: 25, matches: isZip },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', maxMb: 25, matches: isZip },
  'text/plain': { ext: 'txt', maxMb: 25, matches: (b) => !b.includes(0) },
};

/**
 * Accept a single `file` field of the given MIME types.
 * Adds req.file.buffer and req.file.extension, and always deletes the temp file.
 */
function uploadSingle(mimeTypes, maxMb) {
  const labels = mimeTypes.map((m) => FORMATS[m].ext.toUpperCase()).join(', ');
  const receive = multer({
    storage: multer.diskStorage({
      destination: uploadDir,
      filename: (req, file, cb) => cb(null, `file-${randomUUID()}.${FORMATS[file.mimetype].ext}`),
    }),
    defParamCharset: 'utf8',
    limits: { fileSize: maxMb * MB, files: 1 },
    fileFilter: (req, file, cb) =>
      mimeTypes.includes(file.mimetype)
        ? cb(null, true)
        : cb(new BadRequestError(`Unsupported file type. Allowed: ${labels}.`, 'UNSUPPORTED_FILE_TYPE')),
  }).single('file');

  const tooLarge = (mb) => new AppError(`File is too large. Maximum size is ${mb}MB.`, 413, 'FILE_TOO_LARGE');

  return (req, res, next) => {
    res.on('close', () => {
      if (req.file) fs.rm(req.file.path, { force: true }, () => {});
    });

    receive(req, res, async (error) => {
      if (error) {
        if (error.code === 'LIMIT_FILE_SIZE') return next(tooLarge(maxMb));
        if (error instanceof multer.MulterError) return next(new BadRequestError(error.message, error.code));
        return next(error);
      }
      if (!req.file) return next(new BadRequestError('No file uploaded.', 'NO_FILE'));

      const format = FORMATS[req.file.mimetype];
      if (req.file.size > format.maxMb * MB) return next(tooLarge(format.maxMb));
      try {
        req.file.buffer = await fs.promises.readFile(req.file.path);
      } catch (readError) {
        return next(readError);
      }
      if (!format.matches(req.file.buffer)) {
        return next(new BadRequestError('File content does not match its type.', 'INVALID_FILE_CONTENT'));
      }
      req.file.extension = format.ext;
      return next();
    });
  };
}

module.exports = {
  uploadAcademicDocument: uploadSingle(['image/jpeg', 'image/png', 'application/pdf'], 20),
  uploadStudyMaterial: uploadSingle(
    Object.keys(FORMATS).filter((m) => !m.startsWith('image/')),
    25
  ),
};
