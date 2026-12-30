const pkg = require("pg");
const config = require("./env.js");
const logger = require("../utils/logger.js");

const { Pool } = pkg;


const poolConfig = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
      user: config.db.DB_USER_NAME,
      host: config.db.DB_HOST,
      database: config.db.DATABASE_NAME,
      password: config.db.DB_PASS,
      port: config.db.DB_PORT,
    };

if (
  process.env.DB_SSL === "true" ||
  process.env.DATABASE_URL?.includes("sslmode=") ||
  (process.env.NODE_ENV === "production" && process.env.DB_SSL !== "false")
) {
  poolConfig.ssl = { rejectUnauthorized: false };
}

// Fail rather than wait forever when every connection is busy.
poolConfig.connectionTimeoutMillis = 10000;

const pool = new Pool(poolConfig);

// Without a listener, losing an idle connection (a database restart, say) ends the process.
pool.on("error", (error) => logger.error("Idle database connection lost", { reason: error.message }));


pool.on("connect", () => {
  console.log("connection pool established with the database");
});

module.exports = pool;
