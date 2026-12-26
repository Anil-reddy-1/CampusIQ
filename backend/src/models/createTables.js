const pool = require('../config/db');
const logger = require('../utils/logger');

/**
 * Initialize Database Tables
 * Creates required tables, indexes, and constraints if they do not exist.
 * Includes: users, documents, extraction_jobs, timetable_entries, result_records,
 * exam_schedule_entries, deadline_records, rag_documents, document_chunks
 */
async function initializeTables() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create extensions
    await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');
    await client.query('CREATE EXTENSION IF NOT EXISTS "vector";'); // pgvector extension

    // ==================== USERS TABLE ====================
    const createUsersTableQuery = `
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        firebase_uid VARCHAR(128) UNIQUE NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(30),
        role VARCHAR(50) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
        department VARCHAR(100),
        avatar_url TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createUsersTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);');

    // ==================== DOCUMENTS TABLE (for extraction) ====================
    const createDocumentsTableQuery = `
      CREATE TABLE IF NOT EXISTS documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        file_name VARCHAR(255) NOT NULL,
        file_size INTEGER NOT NULL,
        mime_type VARCHAR(50) NOT NULL,
        cloudinary_url TEXT NOT NULL,
        cloudinary_public_id VARCHAR(255),
        document_type VARCHAR(50), -- timetable, result, exam_schedule, deadline
        detected_type VARCHAR(50),
        detection_confidence DECIMAL(3,2),
        manual_override BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createDocumentsTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type);');

    // ==================== EXTRACTION_JOBS TABLE ====================
    const createExtractionJobsTableQuery = `
      CREATE TABLE IF NOT EXISTS extraction_jobs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(50) NOT NULL DEFAULT 'pending',
        attempt_count INTEGER DEFAULT 0,
        confidence_level VARCHAR(20),
        extracted_data JSONB,
        error_message TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createExtractionJobsTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_extraction_jobs_user_id ON extraction_jobs(user_id);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_extraction_jobs_status ON extraction_jobs(status);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_extraction_jobs_document_id ON extraction_jobs(document_id);');

    // ==================== TIMETABLE_ENTRIES TABLE ====================
    const createTimetableEntriesTableQuery = `
      CREATE TABLE IF NOT EXISTS timetable_entries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        extraction_job_id UUID REFERENCES extraction_jobs(id) ON DELETE SET NULL,
        day_of_week VARCHAR(20) NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        subject_name VARCHAR(255) NOT NULL,
        location VARCHAR(255),
        semester_start_date DATE NOT NULL,
        semester_end_date DATE NOT NULL,
        calendar_event_id VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createTimetableEntriesTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_timetable_user_id ON timetable_entries(user_id);');

    // ==================== RESULT_RECORDS TABLE ====================
    const createResultRecordsTableQuery = `
      CREATE TABLE IF NOT EXISTS result_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        extraction_job_id UUID REFERENCES extraction_jobs(id) ON DELETE SET NULL,
        exam_label VARCHAR(255) NOT NULL,
        subject_name VARCHAR(255) NOT NULL,
        marks_obtained DECIMAL(6,2) NOT NULL,
        max_marks DECIMAL(6,2) NOT NULL,
        percentage DECIMAL(5,2) GENERATED ALWAYS AS (marks_obtained / max_marks * 100) STORED,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createResultRecordsTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_results_user_id ON result_records(user_id);');

    // ==================== EXAM_SCHEDULE_ENTRIES TABLE ====================
    const createExamScheduleEntriesTableQuery = `
      CREATE TABLE IF NOT EXISTS exam_schedule_entries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        extraction_job_id UUID REFERENCES extraction_jobs(id) ON DELETE SET NULL,
        subject_name VARCHAR(255) NOT NULL,
        exam_date DATE NOT NULL,
        start_time TIME,
        location VARCHAR(255),
        calendar_event_id VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createExamScheduleEntriesTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_exams_user_id ON exam_schedule_entries(user_id);');

    // ==================== DEADLINE_RECORDS TABLE ====================
    const createDeadlineRecordsTableQuery = `
      CREATE TABLE IF NOT EXISTS deadline_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        extraction_job_id UUID REFERENCES extraction_jobs(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        due_date TIMESTAMPTZ NOT NULL,
        subject_name VARCHAR(255),
        type VARCHAR(50),
        description TEXT,
        calendar_event_id VARCHAR(255),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createDeadlineRecordsTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_deadlines_user_id ON deadline_records(user_id);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_deadlines_due_date ON deadline_records(due_date);');

    // ==================== RAG_DOCUMENTS TABLE (for study materials) ====================
    const createRagDocumentsTableQuery = `
      CREATE TABLE IF NOT EXISTS rag_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        file_type VARCHAR(10) NOT NULL,
        file_size INTEGER NOT NULL,
        cloudinary_url TEXT NOT NULL,
        cloudinary_public_id VARCHAR(255),
        status VARCHAR(50) NOT NULL DEFAULT 'processing',
        chunk_count INTEGER DEFAULT 0,
        error_message TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createRagDocumentsTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_rag_documents_user_id ON rag_documents(user_id);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_rag_documents_status ON rag_documents(status);');

    // ==================== DOCUMENT_CHUNKS TABLE (for RAG with embeddings) ====================
    const createDocumentChunksTableQuery = `
      CREATE TABLE IF NOT EXISTS document_chunks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id UUID NOT NULL REFERENCES rag_documents(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        token_count INTEGER,
        page_reference INTEGER,
        embedding vector(768),
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await client.query(createDocumentChunksTableQuery);
    await client.query('CREATE INDEX IF NOT EXISTS idx_chunks_document_id ON document_chunks(document_id);');
    await client.query('CREATE INDEX IF NOT EXISTS idx_chunks_user_id ON document_chunks(user_id);');
    
    // Create vector index for similarity search
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw 
      ON document_chunks USING hnsw (embedding vector_cosine_ops);
    `);

    // ==================== CHAT_HISTORY TABLE ====================
    await client.query(`
      CREATE TABLE IF NOT EXISTS chat_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        seq BIGINT GENERATED ALWAYS AS IDENTITY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_id UUID NOT NULL,
        role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        citations JSONB NOT NULL DEFAULT '[]',
        tool_calls JSONB NOT NULL DEFAULT '[]',
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await client.query('CREATE INDEX IF NOT EXISTS idx_chat_user_conversation ON chat_history(user_id, conversation_id, seq);');

    // ==================== QUIZZES, FLASHCARDS, WEAK TOPICS ====================
    // questions: [{ id, questionText, options, correctAnswer, explanation }]
    await client.query(`
      CREATE TABLE IF NOT EXISTS quizzes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id UUID REFERENCES rag_documents(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        subject VARCHAR(255) NOT NULL,
        difficulty VARCHAR(20) NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
        questions JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_quizzes_user_id ON quizzes(user_id, created_at DESC);

      -- One attempt per quiz: answers are revealed afterwards, so a retake would not measure anything.
      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        quiz_id UUID NOT NULL UNIQUE REFERENCES quizzes(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        subject VARCHAR(255) NOT NULL,
        answers JSONB NOT NULL,
        score INTEGER NOT NULL,
        total_questions INTEGER NOT NULL,
        percentage DECIMAL(5,2) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_attempts_user_id ON quiz_attempts(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS flashcard_decks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_id UUID REFERENCES rag_documents(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        subject VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_decks_user_id ON flashcard_decks(user_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS flashcards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        deck_id UUID NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        review_outcome VARCHAR(10) CHECK (review_outcome IN ('easy', 'medium', 'hard')),
        last_reviewed_at TIMESTAMPTZ,
        next_review_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_flashcards_deck_id ON flashcards(deck_id, position);

      CREATE TABLE IF NOT EXISTS weak_topics (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        subject_name VARCHAR(255) NOT NULL,
        severity VARCHAR(10) NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
        detection_source VARCHAR(20) NOT NULL CHECK (detection_source IN ('quiz', 'result', 'combined')),
        quiz_accuracy DECIMAL(5,2),
        result_percentage DECIMAL(6,2),
        combined_score DECIMAL(6,2) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_weak_topics_subject ON weak_topics(user_id, LOWER(subject_name));

      -- Cards only remember their latest review; streaks need every day.
      CREATE TABLE IF NOT EXISTS flashcard_reviews (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reviewed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_user_id ON flashcard_reviews(user_id, reviewed_at);
    `);

    // ==================== STUDY PLANS ====================
    await client.query(`
      CREATE TABLE IF NOT EXISTS study_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- one plan per student
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      -- Completed sessions outlive their plan (study_plan_id becomes NULL) as a record of study time.
      CREATE TABLE IF NOT EXISTS study_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        study_plan_id UUID REFERENCES study_plans(id) ON DELETE SET NULL,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        subject_name VARCHAR(255) NOT NULL,
        topic VARCHAR(255),
        scheduled_date DATE NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        duration_minutes INTEGER NOT NULL,
        priority VARCHAR(10) NOT NULL CHECK (priority IN ('low', 'medium', 'high')),
        is_weak_topic BOOLEAN NOT NULL DEFAULT FALSE,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_study_sessions_user_id ON study_sessions(user_id, scheduled_date);
      CREATE INDEX IF NOT EXISTS idx_study_sessions_plan_id ON study_sessions(study_plan_id);
    `);

    // ==================== GOOGLE CALENDAR ====================
    await client.query(`
      CREATE TABLE IF NOT EXISTS calendar_connections (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        access_token_encrypted TEXT,
        refresh_token_encrypted TEXT,
        token_expiry TIMESTAMPTZ,
        calendar_id VARCHAR(255) NOT NULL,
        timezone VARCHAR(64) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
        last_synced_at TIMESTAMPTZ,
        last_error TEXT,
        needs_retry BOOLEAN NOT NULL DEFAULT FALSE,
        connected_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS calendar_oauth_states (
        state_hash CHAR(64) PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        timezone VARCHAR(64) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      );
      -- A deletion waits here as 'pending', since its source row no longer exists.
      CREATE TABLE IF NOT EXISTS calendar_sync_log (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_table VARCHAR(50) NOT NULL,
        source_id UUID NOT NULL,
        action VARCHAR(20) NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
        calendar_event_id VARCHAR(255),
        status VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
        error_message TEXT,
        synced_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_calendar_sync_log_user_id ON calendar_sync_log(user_id, status);
      ALTER TABLE timetable_entries ADD COLUMN IF NOT EXISTS calendar_hash CHAR(64);
      ALTER TABLE timetable_entries ADD COLUMN IF NOT EXISTS teacher VARCHAR(255);
      ALTER TABLE exam_schedule_entries ADD COLUMN IF NOT EXISTS calendar_hash CHAR(64);
      ALTER TABLE deadline_records ADD COLUMN IF NOT EXISTS calendar_hash CHAR(64);
    `);

    await client.query('COMMIT');
    logger.info('✅ Database tables initialized successfully with pgvector support');
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('❌ Failed to initialize database tables:', { error: error.message });
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  initializeTables,
};
