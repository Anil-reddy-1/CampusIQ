const path = require("path");
const dotenv = require("dotenv");
// backend/.env wins; the repo-root .env (used by docker compose) fills in the rest.
dotenv.config({
  path: [path.join(__dirname, "../../.env"), path.join(__dirname, "../../../.env")],
  quiet: true,
});

const env = process.env.NODE_ENV || "development";

function sanitizeRedisUri(uri) {
  if (!uri) return undefined;
  let cleaned = uri.trim().replace(/^["']|["']$/g, "");
  const match = cleaned.match(/(rediss?:\/\/[^\s"']+)/i);
  return match ? match[1] : cleaned;
}

const config = {
  env,
  PORT: process.env.PORT || 4000,
  isDevelopment: () => env === "development",
  isProduction: () => env === "production",
  isTest: () => env === "test",
  db: {
    DB_USER_NAME: process.env.DB_USER_NAME,
    DB_HOST: process.env.DB_HOST,
    DATABASE_NAME: process.env.DATABASE_NAME,
    DB_PORT: process.env.DB_PORT,
    DB_PASS: process.env.DB_PASS,
  },
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || "gemini-flash-latest",
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-lite-latest",
    embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    // The frontend page Google returns to; it passes the code on with the student's own sign-in.
    redirectUri: process.env.GOOGLE_REDIRECT_URI
      || `${(process.env.CLIENT_URL || "http://localhost:5173").replace(/\/+$/, "")}/settings/calendar`,
  },
  encryptionKey: process.env.ENCRYPTION_KEY,
  redis: {
    REDIS_URI: sanitizeRedisUri(process.env.REDIS_URI),
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
      : undefined,
    databaseURL: process.env.FIREBASE_DATABASE_URL,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
  },
};

module.exports = config;
