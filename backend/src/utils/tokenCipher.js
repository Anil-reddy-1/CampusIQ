const crypto = require('crypto');
const config = require('../config/env');

/** AES-256-GCM for secrets stored in the database, as hex `iv:tag:cipher`. */
const isValidKey = (hex) => /^[0-9a-f]{64}$/i.test(hex || '');

function key() {
  if (!isValidKey(config.encryptionKey)) throw new Error('ENCRYPTION_KEY must be 64 hexadecimal characters');
  return Buffer.from(config.encryptionKey, 'hex');
}

function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString('hex')).join(':');
}

function decrypt(stored) {
  const [iv, tag, encrypted] = stored.split(':').map((part) => Buffer.from(part, 'hex'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

module.exports = { encrypt, decrypt, isValidKey };
