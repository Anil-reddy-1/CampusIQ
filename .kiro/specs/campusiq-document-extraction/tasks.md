# Implementation Plan: CampusIQ Document Extraction and Upload System

## Overview

This implementation plan covers the complete document extraction and upload system for CampusIQ, including:
- Document upload and classification using Gemini Vision
- Structured data extraction with review interface
- Google Calendar integration for schedule sync
- RAG document processing for study materials
- Agentic chat with semantic search
- Study planning, quiz generation, and weak topic detection

The system will be built using **JavaScript/Node.js** with Express backend and React frontend.

## Tasks

- [x] 1. Set up core database schema and migrations
  - Create PostgreSQL database schema for documents, extraction_jobs, and structured data tables
  - Add pgvector extension for vector embeddings
  - Create indexes for user_id filtering and performance optimization
  - Write database migration scripts
  - _Requirements: 2.7, 3.11, 4.9, 19.4_

- [x] 2. Implement document upload and storage infrastructure
  - [x] 2.1 Create file upload endpoint with validation
    - Implement multipart/form-data handling with file size and type validation
    - Add MIME type checking for JPG, PNG, and PDF files
    - Implement secure file storage with unique identifiers
    - _Requirements: 2.1, 2.2, 2.8, 19.10_
  
  - [x] 2.2 Implement document classification service
    - Integrate Gemini Vision API for document type detection
    - Build classification prompt for timetable, result, exam_schedule, and deadline types
    - Calculate confidence scores and handle low-confidence scenarios
    - _Requirements: 2.3, 2.4, 2.6_
  
  - [x] 2.3 Create extraction job management system
    - _Status: Jobs run in-process; a durable queue is still to come in 28.1._
    - Create extraction_jobs table records on successful upload
    - Implement job status tracking (pending, processing, needs_review, confirmed, failed)
    - Add job queue processing mechanism
    - _Requirements: 2.7, 3.11_

- [x] 3. Build extraction service with Gemini Vision integration
  - [x] 3.1 Implement extraction service core logic
    - Create extraction prompts for each document type (timetable, result, exam_schedule, deadline)
    - Build Gemini Vision API integration with retry logic
    - Implement JSON extraction and parsing from AI responses
    - Add confidence level calculation (high, medium, low)
    - _Requirements: 3.1, 3.8, 3.9_
  
  - [x] 3.2 Add JSON schema validation for extracted data
    - Define JSON schemas for all four document types
    - Implement Joi validation against schemas
    - Add retry mechanism with enhanced prompts on validation failure
    - Handle extraction failures after two attempts
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.10_
  
  - [x]* 3.3 Write unit tests for extraction service
    - Test schema validation logic for all document types
    - Test confidence level calculation
    - Test retry mechanism with mock Gemini responses
    - _Requirements: 3.6, 3.7, 3.8_

- [x] 4. Create extraction review and confirmation interface
  - [x] 4.1 Build backend API for extraction review
    - Create GET endpoint to retrieve extraction job with document data
    - Implement user_id filtering for security
    - Add POST endpoint for confirming or rejecting extractions
    - Build correctedData handling and persistence logic
    - _Requirements: 4.1, 4.2, 4.3, 4.6, 4.7, 4.8_
  
  - [x] 4.2 Implement structured data persistence
    - Create functions to persist confirmed data to timetable_entries, result_records, exam_schedule_entries, and deadline_records
    - Use transactions to ensure data consistency
    - Store extraction_job_id references for traceability
    - _Requirements: 4.9_
  
  - [x] 4.3 Build React review interface component
    - Create ReviewInterface component with side-by-side document and form layout
    - Pre-populate form fields with extracted data
    - Add confidence level indicators for medium/low confidence fields
    - Implement confirm and reject actions
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_
  
  - [x]* 4.4 Write integration tests for review flow
    - Test end-to-end extraction confirmation flow
    - Test rejection and manual entry fallback
    - Test transaction rollback on errors
    - _Requirements: 4.6, 4.7, 4.8, 4.9_

- [x] 5. Checkpoint - Ensure extraction pipeline works end-to-end
  - Test document upload → classification → extraction → review → confirmation flow
  - Verify all four document types can be processed
  - Ensure all tests pass, ask the user if questions arise

- [x] 6. Implement Google Calendar OAuth and connection management
  - [x] 6.1 Create OAuth flow endpoints
    - _Status: Done. Uses the narrower calendar.app.created scope, because calendar.events cannot create a calendar. Google returns to the frontend, which posts the code with the student signed in._
    - Build /calendar/connect endpoint with OAuth URL generation
    - Implement /calendar/callback handler for authorization code exchange
    - Add token encryption using AES-256 before storage
    - Create dedicated "CampusIQ Academic" calendar
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 19.1_
  
  - [x] 6.2 Build calendar connection management
    - Create calendar_connections table schema
    - Implement disconnect endpoint with token revocation
    - Add connection status tracking (active, revoked)
    - _Requirements: 5.6, 5.7, 5.8, 5.9, 5.10_
  
  - [x]* 6.3 Write unit tests for OAuth flow
    - Test token encryption and decryption
    - Test OAuth callback handling
    - Test disconnect logic
    - _Requirements: 5.3, 5.4, 5.7, 5.8_

- [ ] 7. Build Calendar Sync Service for schedule synchronization
  - [x] 7.1 Implement timetable sync logic
    - Create recurring weekly events for timetable entries
    - Set recurrence rules (RRULE) from semester start to end dates
    - Map timetable fields to Google Calendar event properties
    - Store calendar_event_id in timetable_entries
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.8_
  
  - [x] 7.2 Implement deadline and exam sync logic
    - Create single-instance events for deadlines and exams
    - Add reminder configurations (24 hours email, 1 hour popup)
    - Store calendar_event_id in deadline_records and exam_schedule_entries
    - _Requirements: 6.6, 6.7, 6.8_
  
  - [x] 7.3 Add update and delete sync operations
    - _Status: Done, with the My Schedule page for editing and deleting saved entries._
    - Implement event update logic using stored calendar_event_id
    - Implement event deletion logic
    - Ensure idempotent operations
    - _Requirements: 6.9, 6.10, 6.13_
  
  - [ ] 7.4 Implement retry and error handling
    - _Status: Done except notification emails (needs the email service); Settings and the dashboard show the problem instead._
    - Add exponential backoff retry logic (up to 3 attempts)
    - Handle OAuth token refresh failures
    - Implement calendar_sync_log for operation tracking
    - Add notification emails on sync failures
    - _Requirements: 6.11, 6.12, 6.14, 23.2_
  
  - [x]* 7.5 Write integration tests for calendar sync
    - Test timetable recurring event creation
    - Test deadline event creation
    - Test event updates and deletions
    - Test retry logic with mock API failures
    - _Requirements: 6.1, 6.6, 6.7, 6.9, 6.10, 6.11_

- [ ] 8. Checkpoint - Verify calendar integration works correctly
    - _Status: Tested against a simulated Google only; a run with real Google credentials is still needed._
  - Test OAuth flow and calendar creation
  - Test timetable sync with recurring events
  - Test deadline sync with reminders
  - Ensure all tests pass, ask the user if questions arise

- [ ] 9. Implement RAG document processing system
  - [x] 9.1 Create RAG document upload and text extraction
    - Build upload endpoint for PDF, PPTX, DOCX, and TXT files
    - Implement text extraction for each file type
    - Create rag_documents table records with status tracking
    - _Requirements: 7.1, 7.2, 7.3_
  
  - [x] 9.2 Implement text chunking with overlap
    - Build text segmentation logic (500-800 tokens per chunk, 100 token overlap)
    - Maintain page_reference metadata for chunks
    - Store chunks in document_chunks table
    - _Requirements: 7.4, 7.10_
  
  - [x] 9.3 Integrate Gemini Embeddings for vector generation
    - Use Gemini embedding-001 model for chunk embeddings
    - Process chunks in batches with rate limiting
    - Store embeddings as vector(768) in PostgreSQL with pgvector
    - Create vector index for similarity search
    - _Requirements: 7.5, 7.6, 7.7_
  
  - [ ] 9.4 Add processing status updates and error handling
    - _Status: Status and failure handling are done. Remaining: failure email (24) and a durable queue (28.1)._
    - Update rag_documents status to ready on success
    - Handle processing failures and send notifications
    - Implement async processing queue
    - _Requirements: 7.8, 7.9, 23.5_
  
  - [x]* 9.5 Write unit tests for RAG processing
    - Test text extraction for different file types
    - Test chunking logic with overlap
    - Test embedding generation
    - _Requirements: 7.3, 7.4, 7.5_

- [x] 10. Build semantic search service
  - [x] 10.1 Implement vector similarity search
    - Generate query embeddings using Gemini
    - Perform pgvector cosine similarity search with user_id filtering
    - Return top K results with similarity scores
    - Include source document and page reference metadata
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
  
  - [x] 10.2 Add Redis caching for search results
    - Cache identical queries for 10 minutes
    - Implement cache key generation
    - Add cache invalidation logic
    - _Requirements: 8.6_
  
  - [x]* 10.3 Write unit tests for semantic search
    - Test query embedding generation
    - Test vector similarity search
    - Test caching behavior
    - _Requirements: 8.1, 8.2, 8.3, 8.6_

- [ ] 11. Implement Agentic Chat system with tool access
  - [ ] 11.1 Define chat tools and function declarations
    - _Status: Remaining: get_student_memory (after 18)._
    - Create tool definitions for vector_search, get_timetable, get_exam_schedule, get_deadlines, get_results, get_quiz_history, get_student_memory
    - Define parameter schemas for each tool
    - Build tool executor functions
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6_
  
  - [x] 11.2 Build chat service with Gemini integration
    - Integrate Gemini 1.5 Pro with function calling
    - Implement conversation history management
    - Build system prompt with context guidelines
    - Handle multi-turn conversations with tool calls
    - _Requirements: 9.1, 9.7, 9.8, 9.13_
  
  - [ ] 11.3 Add response generation and citation logic
    - _Status: Citations and not-found handling are done. Remaining: response streaming and first-token latency tracking._
    - Implement source document citations in responses
    - Add explicit messaging when information is not available
    - Ensure untrusted content handling in prompts
    - Track first-token latency
    - _Requirements: 9.7, 9.9, 9.10, 9.11_
  
  - [x] 11.4 Implement chat persistence and caching
    - Store messages in chat_history table with conversation threading
    - Add tool_calls and tool_results to message records
    - Implement response caching for identical query-context combinations (15 minutes)
    - _Requirements: 9.12, 9.14_
  
  - [x]* 11.5 Write integration tests for agentic chat
    - Test tool selection and execution
    - Test multi-turn conversations
    - Test citation generation
    - Test caching behavior
    - _Requirements: 9.1, 9.2, 9.3, 9.9, 9.14_

- [x] 12. Checkpoint - Test RAG and chat functionality
  - Upload test documents and verify processing
  - Test semantic search with various queries
  - Test chat with different tool combinations
  - Ensure all tests pass, ask the user if questions arise

- [x] 13. Build study plan generation system
  - [x] 13.1 Create study plan data models and tables
    - Implement study_plans and study_sessions table schemas
    - Add indexes for efficient querying
    - _Requirements: 10.7_
  
  - [x] 13.2 Implement priority calculation algorithm
    - Calculate subject priorities based on exam proximity
    - Factor in weak topics from detection system
    - Consider poor exam results
    - Normalize priorities to high/medium/low levels
    - _Requirements: 10.1, 10.3, 10.4_
  
  - [x] 13.3 Build available time slot finder
    - Retrieve timetable entries to find free time slots
    - Identify gaps between classes (minimum 1 hour)
    - Generate available slots across date range
    - _Requirements: 10.2, 10.6_
  
  - [x] 13.4 Implement session allocation logic
    - Allocate study sessions to available slots
    - Prioritize high-priority subjects
    - Ensure no conflicts with timetable entries
    - Generate specific time blocks for each session
    - _Requirements: 10.5, 10.6_
  
  - [x] 13.5 Add study plan persistence and completion tracking
    - Store generated plans and sessions in database
    - Implement mark-as-completed functionality
    - Add cache invalidation on updates
    - _Requirements: 10.7, 10.8, 10.9_
  
  - [x]* 13.6 Write unit tests for study plan generation
    - Test priority calculation algorithm
    - Test time slot finder with various timetables
    - Test session allocation logic
    - _Requirements: 10.1, 10.2, 10.4, 10.6_

- [x] 14. Implement quiz generation and scoring
  - [x] 14.1 Create quiz data models
    - Implement quizzes and quiz_attempts table schemas
    - Add indexes for user_id and quiz_id
    - _Requirements: 11.6, 11.9_
  
  - [x] 14.2 Build quiz generation service
    - Allow selection of RAG document or topic
    - Retrieve relevant document chunks for context
    - Generate 5-10 multiple-choice questions with 4 options each using Gemini
    - Ensure exactly 1 correct answer per question
    - Store quiz with questions and correct answers
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6_
  
  - [x] 14.3 Implement quiz scoring and feedback
    - Accept student answers and calculate score
    - Generate explanations for correct and incorrect answers
    - Store quiz attempts with timestamps and scores
    - _Requirements: 11.7, 11.8, 11.9_
  
  - [x] 14.4 Add weak topic flagging from quiz results
    - Update weak_topics when quiz accuracy falls below 60%
    - Trigger weak topic detection after quiz scoring
    - _Requirements: 11.10, 13.1_
  
  - [x]* 14.5 Write unit tests for quiz generation
    - Test question generation with various inputs
    - Test scoring logic
    - Test explanation generation
    - _Requirements: 11.4, 11.5, 11.7, 11.8_

- [x] 15. Build flashcard generation system
  - [x] 15.1 Create flashcard data model
    - Implement flashcards table with spaced repetition fields
    - Add review tracking fields (next_review_date, review_outcome)
    - _Requirements: 12.4, 12.5_
  
  - [x] 15.2 Implement flashcard generation service
    - Allow selection of RAG document or topic
    - Retrieve relevant document chunks
    - Generate 10-20 question-answer pairs using Gemini
    - Store flashcards with subject associations
    - _Requirements: 12.1, 12.2, 12.3, 12.4_
  
  - [x] 15.3 Add spaced repetition scheduling logic
    - Record review outcomes (easy, medium, hard)
    - Calculate next review date based on outcome (easy=7 days, medium=3 days, hard=1 day)
    - Update review timestamps
    - _Requirements: 12.6, 12.7_
  
  - [x]* 15.4 Write unit tests for flashcard system
    - Test flashcard generation
    - Test spaced repetition algorithm
    - Test review outcome handling
    - _Requirements: 12.3, 12.6, 12.7_

- [ ] 16. Implement weak topic detection system
  - [x] 16.1 Create weak_topics data model
    - Implement weak_topics table with severity levels
    - Add indexes for user_id
    - _Requirements: 13.4_
  
  - [x] 16.2 Build detection algorithm
    - Analyze quiz attempts with 3+ attempts threshold
    - Check result_records for marks below 50%
    - Combine quiz and exam data with weighted scoring
    - Calculate overall weakness scores by subject
    - _Requirements: 13.1, 13.2, 13.3_
  
  - [ ] 16.3 Add weak topic notifications
    - _Status: Dashboard display and suggestions are done. Remaining: email (after 24)._
    - Send email notifications when new weak topics detected
    - Display weak topics on student dashboard
    - Provide actionable suggestions
    - _Requirements: 13.5, 13.6, 14.3_
  
  - [ ]* 16.4 Write unit tests for weak topic detection
    - _Status: Detection and severity are covered in backend/test/quiz.test.js. Remaining: notifications._
    - Test detection with various quiz and result combinations
    - Test severity calculation
    - Test notification triggering
    - _Requirements: 13.1, 13.2, 13.3_

- [ ] 17. Build student dashboard with analytics
  - [x] 17.1 Create dashboard data aggregation service
    - Calculate total study hours for current week
    - Calculate study streak (consecutive days)
    - Aggregate subject-wise performance from quizzes and results
    - Retrieve upcoming deadlines and exams sorted by date
    - _Requirements: 14.1, 14.2, 14.5_
  
  - [x] 17.2 Implement dashboard caching
    - Cache dashboard data for 5 minutes
    - Add cache invalidation on quiz completion and extraction confirmation
    - _Requirements: 14.7, 14.8_
  
  - [ ] 17.3 Build React dashboard component
    - _Status: Done._
    - Display study statistics and streak counter
    - Show weak topics with severity indicators
    - List upcoming deadlines and exams
    - Show subject-wise performance charts
    - Display calendar connection status with CTA
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_
  
  - [x]* 17.4 Write integration tests for dashboard
    - Test data aggregation accuracy
    - Test caching behavior
    - Test cache invalidation
    - _Requirements: 14.7, 14.8_

- [ ] 18. Implement student memory personalization system
  - [ ] 18.1 Create student_memory data model
    - Implement student_memory table for preferences and patterns
    - Add JSONB fields for flexible data storage
    - _Requirements: 15.1_
  
  - [ ] 18.2 Build memory update logic
    - Update memory after study plan generation with adherence patterns
    - Track recurring weak topics across assessment cycles
    - Store personalization context for chat
    - _Requirements: 15.3, 15.4_
  
  - [ ] 18.3 Integrate memory with agentic chat
    - Query student_memory during chat for personalization context
    - Use memory to tailor study plan recommendations
    - _Requirements: 15.2, 15.5_

- [ ] 19. Checkpoint - Test study tools and analytics
  - Generate and test study plans with various scenarios
  - Create and take quizzes, verify scoring and weak topic detection
  - Generate flashcards and test spaced repetition
  - Verify dashboard displays correct analytics
  - Ensure all tests pass, ask the user if questions arise

- [ ] 20. Implement admin account management endpoints
  - [ ] 20.1 Build admin user management API
    - Create searchable list endpoint for all student accounts
    - Add filtering by account status (active, suspended)
    - Implement suspend and reinstate actions
    - _Requirements: 16.1, 16.2, 16.3, 16.5_
  
  - [ ] 20.2 Add authentication blocking for suspended accounts
    - Check account status during JWT verification
    - Return 403 for suspended accounts
    - _Requirements: 16.4_
  
  - [ ] 20.3 Implement admin role access restrictions
    - Block admin access to student content endpoints (documents, chat, RAG)
    - Add middleware to reject admin JWT tokens on student routes
    - _Requirements: 16.6, 16.7_
  
  - [ ]* 20.4 Write unit tests for admin management
    - Test account suspension and reinstatement
    - Test authentication blocking
    - Test access restrictions
    - _Requirements: 16.3, 16.4, 16.5, 16.6_

- [ ] 21. Build admin extraction metrics dashboard
  - [ ] 21.1 Create metrics aggregation queries
    - Calculate extraction success rate by document type
    - Compute confidence level distribution
    - Calculate average processing time per document type
    - Track extraction failure rate over time
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5_
  
  - [ ] 21.2 Implement anonymization for metrics
    - Ensure all metrics are anonymized to prevent student identification
    - _Requirements: 17.6_
  
  - [ ] 21.3 Build React admin metrics component
    - Display success rates with charts
    - Show confidence distribution
    - Display processing times
    - Show failure trends over time
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5_

- [ ] 22. Implement admin system health monitoring
  - [ ] 22.1 Build system health metrics collectors
    - Track extraction queue depth
    - Calculate average queue wait time (last hour)
    - Monitor calendar sync failure rate (last 24 hours)
    - Track API error rate by endpoint (last hour)
    - Monitor database connection pool utilization
    - Track Redis cache hit rate
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_
  
  - [ ] 22.2 Add alerting logic
    - Alert when extraction queue depth exceeds 100
    - Alert when calendar sync failure rate exceeds 10%
    - _Requirements: 18.7, 18.8_
  
  - [ ] 22.3 Build React system health dashboard
    - Display real-time metrics
    - Show alerts prominently
    - Add auto-refresh capability
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5, 18.6_

- [ ] 23. Implement comprehensive security measures
  - [ ] 23.1 Add authentication and authorization middleware
    - Implement Firebase JWT verification on all protected routes
    - Add email verification enforcement
    - Implement role-based access control
    - Filter all DB queries by user_id from verified token
    - _Requirements: 19.2, 19.3, 19.4, 19.5, 1.4, 1.5, 1.6_
  
  - [ ] 23.2 Implement rate limiting
    - Add rate limiting on auth endpoints (5 req/min per IP)
    - Add rate limiting on extraction endpoints (10 uploads/hour per student)
    - Add rate limiting on chat endpoints (30 messages/hour per student)
    - _Requirements: 19.7, 19.8, 19.9_
  
  - [ ] 23.3 Add file upload security
    - Validate MIME types before processing
    - Implement malware scanning for uploaded files
    - Configure CORS for known frontend origins only
    - Use parameterized queries to prevent SQL injection
    - _Requirements: 19.6, 19.10, 19.11, 19.12_
  
  - [ ]* 23.4 Write security integration tests
    - Test JWT validation with invalid tokens
    - Test rate limiting enforcement
    - Test MIME type validation
    - Test SQL injection prevention
    - _Requirements: 19.2, 19.3, 19.7, 19.10_

- [ ] 24. Implement email notification system with Brevo
  - [ ] 24.1 Integrate Brevo API
    - Configure Brevo client with API key
    - Create email templates for various notifications
    - _Requirements: 20.1_
  
  - [ ] 24.2 Build notification services
    - Send email verification on signup
    - Send extraction failure notifications
    - Send weak topic detection notifications
    - Send calendar sync failure notifications
    - _Requirements: 20.1, 20.2, 20.3, 20.4_
  
  - [ ] 24.3 Add notification delivery logic
    - Ensure 60-second delivery SLA
    - Include action links in emails
    - Prevent duplicate deadline reminders (Google Calendar handles this)
    - _Requirements: 20.5, 20.6, 20.7_
  
  - [ ]* 24.4 Write unit tests for email notifications
    - Test email template generation
    - Test notification triggering logic
    - Mock Brevo API calls
    - _Requirements: 20.1, 20.2, 20.3, 20.4_

- [ ] 25. Implement error handling and fallback mechanisms
  - [ ] 25.1 Add extraction fallback to manual entry
    - Present manual entry form when extraction fails twice
    - Use same schema fields as automated extraction
    - _Requirements: 23.1_
  
  - [ ] 25.2 Implement async operation queueing
    - Queue calendar sync operations if Google API unavailable
    - Queue RAG processing if Gemini unavailable
    - Implement retry without blocking user workflow
    - _Requirements: 23.2, 23.3_
  
  - [ ] 25.3 Add comprehensive error logging
    - Log all errors with request context
    - Return user-friendly messages without internal details
    - _Requirements: 23.6, 23.7_
  
  - [ ] 25.4 Build error response handlers
    - Show clear error messages on upload failures with retry options
    - Update RAG document status to failed on processing errors
    - Handle Gemini unavailability gracefully
    - _Requirements: 23.3, 23.4, 23.5_

- [ ] 26. Implement data retention and deletion system
  - [ ] 26.1 Build account deletion service
    - Delete all associated records (extraction_jobs, timetable_entries, result_records, etc.)
    - Delete uploaded files from storage
    - Revoke calendar connection and delete OAuth tokens
    - Complete deletion within 24 hours
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 1.8_
  
  - [ ] 26.2 Handle calendar event preservation
    - Do not delete Google Calendar events on account deletion
    - Provide clear messaging about calendar event retention
    - _Requirements: 24.5_
  
  - [ ] 26.3 Implement anonymized metrics retention
    - Retain anonymized aggregate metrics after account deletion
    - _Requirements: 24.6_
  
  - [ ]* 26.4 Write integration tests for data deletion
    - Test complete account deletion flow
    - Verify all associated records are deleted
    - Verify files are removed from storage
    - _Requirements: 24.1, 24.2, 24.3_

- [ ] 27. Add accessibility features to frontend
  - [ ] 27.1 Implement WCAG 2.1 Level AA compliance
    - Ensure keyboard navigation on review interface
    - Add text alternatives for document images
    - Maintain 4.5:1 contrast ratio for all text
    - _Requirements: 22.1, 22.2, 22.3_
  
  - [ ] 27.2 Add ARIA labels and screen reader support
    - Add proper ARIA labels to interactive elements
    - Associate labels with all form fields
    - Add visible focus indicators
    - _Requirements: 22.4, 22.5, 22.6_

- [ ] 28. Optimize for performance requirements
  - [ ] 28.1 Implement async job processing
    - Use job queue for extraction processing
    - Process RAG documents asynchronously
    - Prevent blocking on long-running operations
    - _Requirements: 21.6_
  
  - [ ] 28.2 Add Redis caching strategy
    - Cache dashboard data (5 minutes)
    - Cache search results (10 minutes)
    - Cache chat responses (15 minutes)
    - Implement cache invalidation logic
    - _Requirements: 8.6, 9.14, 14.7_
  
  - [ ] 28.3 Optimize database queries
    - Add indexes for user_id filtering
    - Add vector index for similarity search
    - Optimize aggregation queries for dashboard and metrics
    - _Requirements: 8.5, 21.5_
  
  - [ ] 28.4 Implement horizontal scaling
    - Design stateless backend instances
    - Configure load balancer
    - Ensure session management via Redis
    - Test concurrent uploads from 100 students
    - _Requirements: 21.7, 21.8_
  
  - [ ]* 28.5 Write performance tests
    - Test extraction processing time (<15 seconds)
    - Test chat first-token latency (<2.5 seconds)
    - Test semantic search response time (<2 seconds)
    - Test API health check response (<200ms)
    - _Requirements: 21.1, 21.2, 21.3, 21.5_

- [ ] 29. Final integration and end-to-end testing
  - [ ]* 29.1 Write end-to-end test suite
    - Test complete student signup → upload → extraction → calendar sync flow
    - Test RAG document upload → processing → semantic search → chat flow
    - Test quiz generation → taking → scoring → weak topic detection flow
    - Test study plan generation with various data scenarios
    - Test admin dashboards and user management
    - _Requirements: All requirements_
  
  - [ ]* 29.2 Perform load and stress testing
    - Test system under concurrent user load
    - Test extraction queue handling under high volume
    - Test database connection pool under stress
    - Verify 99.5% uptime capability
    - _Requirements: 21.4, 21.7, 21.8_

- [ ] 30. Final checkpoint - Complete system verification
  - Verify all features work end-to-end
  - Ensure all security measures are in place
  - Validate performance benchmarks are met
  - Confirm accessibility standards are met
  - Run complete test suite and ensure all tests pass
  - Ask the user if questions arise before deployment

## Notes

- Tasks marked with `*` are optional test-related sub-tasks and can be skipped for faster MVP
- Each task references specific requirements for traceability
- The implementation uses JavaScript/Node.js for backend and React for frontend
- Checkpoints ensure incremental validation throughout development
- Security and performance are integrated throughout the implementation, not added at the end
- The system is designed for horizontal scalability with stateless backend instances

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "2.2"] },
    { "id": 2, "tasks": ["2.3", "3.1"] },
    { "id": 3, "tasks": ["3.2", "3.3"] },
    { "id": 4, "tasks": ["4.1", "4.2"] },
    { "id": 5, "tasks": ["4.3", "4.4"] },
    { "id": 6, "tasks": ["6.1"] },
    { "id": 7, "tasks": ["6.2", "6.3"] },
    { "id": 8, "tasks": ["7.1", "7.2"] },
    { "id": 9, "tasks": ["7.3", "7.4", "7.5"] },
    { "id": 10, "tasks": ["9.1"] },
    { "id": 11, "tasks": ["9.2"] },
    { "id": 12, "tasks": ["9.3"] },
    { "id": 13, "tasks": ["9.4", "9.5"] },
    { "id": 14, "tasks": ["10.1"] },
    { "id": 15, "tasks": ["10.2", "10.3"] },
    { "id": 16, "tasks": ["11.1"] },
    { "id": 17, "tasks": ["11.2"] },
    { "id": 18, "tasks": ["11.3"] },
    { "id": 19, "tasks": ["11.4", "11.5"] },
    { "id": 20, "tasks": ["13.1"] },
    { "id": 21, "tasks": ["13.2", "13.3"] },
    { "id": 22, "tasks": ["13.4"] },
    { "id": 23, "tasks": ["13.5", "13.6"] },
    { "id": 24, "tasks": ["14.1"] },
    { "id": 25, "tasks": ["14.2"] },
    { "id": 26, "tasks": ["14.3", "14.4", "14.5"] },
    { "id": 27, "tasks": ["15.1"] },
    { "id": 28, "tasks": ["15.2"] },
    { "id": 29, "tasks": ["15.3", "15.4"] },
    { "id": 30, "tasks": ["16.1"] },
    { "id": 31, "tasks": ["16.2"] },
    { "id": 32, "tasks": ["16.3", "16.4"] },
    { "id": 33, "tasks": ["17.1"] },
    { "id": 34, "tasks": ["17.2"] },
    { "id": 35, "tasks": ["17.3", "17.4"] },
    { "id": 36, "tasks": ["18.1", "18.2", "18.3"] },
    { "id": 37, "tasks": ["20.1"] },
    { "id": 38, "tasks": ["20.2", "20.3", "20.4"] },
    { "id": 39, "tasks": ["21.1", "21.2"] },
    { "id": 40, "tasks": ["21.3"] },
    { "id": 41, "tasks": ["22.1"] },
    { "id": 42, "tasks": ["22.2", "22.3"] },
    { "id": 43, "tasks": ["23.1"] },
    { "id": 44, "tasks": ["23.2", "23.3", "23.4"] },
    { "id": 45, "tasks": ["24.1"] },
    { "id": 46, "tasks": ["24.2"] },
    { "id": 47, "tasks": ["24.3", "24.4"] },
    { "id": 48, "tasks": ["25.1", "25.2"] },
    { "id": 49, "tasks": ["25.3", "25.4"] },
    { "id": 50, "tasks": ["26.1"] },
    { "id": 51, "tasks": ["26.2", "26.3", "26.4"] },
    { "id": 52, "tasks": ["27.1", "27.2"] },
    { "id": 53, "tasks": ["28.1"] },
    { "id": 54, "tasks": ["28.2"] },
    { "id": 55, "tasks": ["28.3"] },
    { "id": 56, "tasks": ["28.4", "28.5"] },
    { "id": 57, "tasks": ["29.1", "29.2"] }
  ]
}
```
