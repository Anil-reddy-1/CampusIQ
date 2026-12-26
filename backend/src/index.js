const express = require("express");
const cors = require("cors");
const config = require("./config/env.js");
const googleCalendar = require("./config/googleCalendar.js");
const pool = require("./config/db.js");
const { connectRedis, disconnectRedis } = require("./config/redis.js");
const { errorHandler, notFoundHandler } = require("./middleware/errorHandler.js");
const { requestLogger } = require("./middleware/requestLogger.js");
const { success } = require("./utils/response.js");
const { ForbiddenError } = require("./utils/error.js");
const logger = require("./utils/logger.js");
const userRoutes = require("./routes/user.routes.js");
const extractionRoutes = require("./routes/extraction.routes.js");
const ragRoutes = require("./routes/rag.routes.js");
const chatRoutes = require("./routes/chat.routes.js");
const quizRoutes = require("./routes/quiz.routes.js");
const flashcardRoutes = require("./routes/flashcard.routes.js");
const planRoutes = require("./routes/plan.routes.js");
const analyticsRoutes = require("./routes/analytics.routes.js");
const calendarRoutes = require("./routes/calendar.routes.js");
const scheduleRoutes = require("./routes/schedule.routes.js");
const calendarSyncService = require("./services/calendarSyncService.js");
const extractionService = require("./services/extractionService.js");
const ragService = require("./services/ragService.js");
const { initializeTables } = require("./models/createTables.js");

const app = express();
const port = process.env.PORT || 4001;
const MAINTENANCE_MS = 5 * 60 * 1000;
// docker stop kills the process after 10 seconds.
const SHUTDOWN_MS = 8000;

// Body parser
app.use(express.json());

// CORS Configuration (supports comma-separated origins in ALLOWED_ORIGIN env)
const allowedOrigins = (process.env.ALLOWED_ORIGIN || process.env.CLIENT_URL || "http://localhost:5173,http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new ForbiddenError("This origin is not allowed.", "ORIGIN_NOT_ALLOWED"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
};

app.use(cors(corsOptions));

// Request / Response logging (must be before routes)
app.use(requestLogger);

// Routes
app.use("/api/users", userRoutes);
app.use("/api/extraction", extractionRoutes);
app.use("/api/documents", ragRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/flashcards", flashcardRoutes);
app.use("/api/plans", planRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/timetable", scheduleRoutes("timetable"));
app.use("/api/exams", scheduleRoutes("exams"));
app.use("/api/deadlines", scheduleRoutes("deadlines"));

// Root Health / DB Connection Test
app.get("/", async (req, res) => {
  await pool.query("SELECT 1");
  return success(res, { message: "CampusIQ API is running" });
});

// Error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

/** Finish open requests, then stop. Interrupted jobs are marked as failed by the next sweep. */
function stopOn(signal, server) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_MS).unref();
    server.close(async () => {
      await Promise.allSettled([disconnectRedis(), pool.end()]);
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}

/** Jobs run in this process, so a restart loses them. They are swept once they are clearly overdue. */
async function failInterruptedWork() {
  const results = await Promise.allSettled([extractionService.failInterruptedJobs(), ragService.failInterruptedDocuments()]);
  for (const { reason } of results) if (reason) logger.error("Sweeping interrupted work failed", { reason: reason.message });
}

async function start() {
  // Redis is only a cache: connect in the background so an outage can't block startup.
  connectRedis().catch((error) => logger.error("Redis connection failed", { reason: error.message }));

  try {
    await initializeTables();
  } catch (error) {
    // Serving with a missing or half-updated schema would fail in confusing ways.
    logger.error("Failed to initialize database", { reason: error.message });
    process.exit(1);
  }
  await failInterruptedWork();

  if (config.google.clientId && !googleCalendar.isConfigured()) {
    logger.warn("Google Calendar is off: set GOOGLE_CLIENT_SECRET and a 64-character hexadecimal ENCRYPTION_KEY");
  }
  const resumeCalendars = (options) => calendarSyncService.resumeAll(options)
    .catch((error) => logger.error("Resuming calendar syncs failed", { reason: error.message }));
  resumeCalendars();
  setInterval(() => {
    resumeCalendars({ onlyFailed: true });
    failInterruptedWork();
  }, MAINTENANCE_MS).unref();

  const server = app.listen(port, () => logger.info(`Server running on port ${port}`));
  stopOn("SIGINT", server);
  stopOn("SIGTERM", server);
}

if (require.main === module) start();

module.exports = app;
