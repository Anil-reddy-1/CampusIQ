# Requirements Document

## Introduction

CampusIQ is a student-focused academic copilot that eliminates manual transcription of academic documents through AI-powered extraction and Google Calendar integration. The system enables students to photograph or upload academic documents (timetables, marksheets, exam schedules, deadline notices) and automatically converts them into structured, actionable data. Extracted schedules and deadlines sync to the student's Google Calendar, while an AI study toolkit provides personalized assistance grounded in the student's actual academic data.

The platform supports exactly two roles: Student (the primary end user who manages their own academic life) and Admin (who operates the platform without access to individual student content). There is no institutional or faculty role—all academic data originates from student uploads.

## Glossary

- **System**: The CampusIQ platform comprising frontend, backend, AI services, and data layer
- **Student**: A registered user with the student role who uploads documents and uses study tools
- **Admin**: A platform operator with the admin role who manages accounts and system health
- **Extraction_Service**: The backend component that processes uploaded documents using Gemini Vision
- **Document**: An uploaded image or PDF file containing academic information
- **Extraction_Job**: A processing task that converts a Document into structured data
- **Structured_Data**: JSON output from an Extraction_Job following a predefined schema
- **Confidence_Level**: A quality indicator (high/medium/low) attached to Structured_Data
- **Review_Interface**: The UI component where Students confirm or correct extracted data
- **Timetable_Entry**: A structured record representing a class schedule with day, time, subject, and location
- **Result_Record**: A structured record representing exam marks with subject, obtained marks, and maximum marks
- **Exam_Schedule_Entry**: A structured record representing an exam date with subject, date, and time
- **Deadline_Record**: A structured record representing an assignment or exam deadline
- **Calendar_Connection**: An OAuth-authorized link between a Student account and Google Calendar
- **Calendar_Sync_Service**: The backend component that creates and updates Google Calendar events
- **Calendar_Event**: A Google Calendar entry created by the System for a Timetable_Entry or Deadline_Record
- **RAG_Document**: A note, slide, or syllabus uploaded for semantic search, not extraction
- **Document_Chunk**: A segmented portion of a RAG_Document with embeddings for vector search
- **Agentic_Chat**: The conversational AI assistant that uses tools to answer Student queries
- **Study_Plan**: A generated revision schedule grounded in extracted exam dates and timetable
- **Quiz**: An AI-generated assessment based on uploaded RAG_Documents
- **Weak_Topic**: A subject or topic flagged as needing attention based on quiz or result data
- **Student_Memory**: A personalization store containing preferences and recurring patterns

## Requirements

### Requirement 1: Student Account Management

**User Story:** As a Student, I want to create and manage my account, so that I can securely access my personalized academic data.

#### Acceptance Criteria

1.1. THE System SHALL allow Student signup via Firebase Authentication using email and password

1.2. WHEN a Student completes signup, THE System SHALL send an email verification message within 30 seconds

1.3. THE System SHALL require email verification before granting access to protected features

1.4. WHEN a Student logs in with verified credentials, THE System SHALL issue a Firebase JWT token valid for 24 hours

1.5. THE System SHALL validate the Firebase JWT token on every protected API request

1.6. THE System SHALL filter all database queries by the authenticated user_id from the verified token

1.7. THE System SHALL support only two roles: student and admin

1.8. WHEN a Student requests account deletion, THE System SHALL delete all associated data within 24 hours

### Requirement 2: Document Upload and Classification

**User Story:** As a Student, I want to upload academic documents in various formats, so that the System can extract structured information from them.

#### Acceptance Criteria

2.1. THE System SHALL accept image uploads in JPG and PNG formats with maximum file size of 10MB

2.2. THE System SHALL accept PDF uploads with maximum file size of 20MB

2.3. WHEN a Student uploads a Document, THE System SHALL classify the document type as timetable, result, exam_schedule, or deadline

2.4. THE System SHALL automatically detect document type using visual analysis

2.5. THE System SHALL allow Students to override the automatically detected document type

2.6. WHEN classification confidence is below 70 percent, THE System SHALL prompt the Student to select the document type manually

2.7. THE System SHALL create an Extraction_Job record with status pending within 1 second of successful upload

2.8. THE System SHALL store uploaded Documents in secure storage with unique identifiers

### Requirement 3: Structured Data Extraction

**User Story:** As a Student, I want the System to extract structured data from my uploaded documents, so that I don't have to manually transcribe information.

#### Acceptance Criteria

3.1. WHEN an Extraction_Job is created, THE Extraction_Service SHALL submit the Document to Gemini Vision with a type-specific extraction prompt

3.2. THE Extraction_Service SHALL extract Timetable_Entries according to the schema: day_of_week, start_time, end_time, subject_name, location, semester_start_date, semester_end_date

3.3. THE Extraction_Service SHALL extract Result_Records according to the schema: exam_label, subject_name, marks_obtained, max_marks

3.4. THE Extraction_Service SHALL extract Exam_Schedule_Entries according to the schema: subject_name, exam_date, start_time

3.5. THE Extraction_Service SHALL extract Deadline_Records according to the schema: title, due_date, subject_name, type

3.6. THE Extraction_Service SHALL validate extracted Structured_Data against the JSON schema for its document type

3.7. IF schema validation fails, THEN THE Extraction_Service SHALL retry extraction once with an enhanced prompt

3.8. THE Extraction_Service SHALL assign a Confidence_Level of high, medium, or low to each extraction

3.9. THE Extraction_Service SHALL complete processing within 15 seconds for single-page documents

3.10. IF extraction fails twice, THEN THE System SHALL present a manual entry form to the Student

3.11. THE System SHALL update Extraction_Job status to needs_review upon successful extraction

### Requirement 4: Extraction Review and Confirmation

**User Story:** As a Student, I want to review and correct extracted data before it is saved, so that I can ensure accuracy.

#### Acceptance Criteria

4.1. WHEN an Extraction_Job status is needs_review, THE System SHALL present the Review_Interface to the Student

4.2. THE Review_Interface SHALL display the original uploaded Document alongside the extracted fields

4.3. THE Review_Interface SHALL pre-populate all extracted fields in editable form controls

4.4. WHEN Confidence_Level is medium or low, THE Review_Interface SHALL highlight all fields with warning indicators

4.5. THE System SHALL allow Students to edit any extracted field before confirmation

4.6. THE System SHALL not persist Structured_Data until the Student explicitly confirms

4.7. WHEN a Student confirms extraction, THE System SHALL update Extraction_Job status to confirmed

4.8. WHEN a Student rejects extraction, THE System SHALL update Extraction_Job status to failed and offer manual entry

4.9. THE System SHALL persist confirmed Timetable_Entries, Result_Records, Exam_Schedule_Entries, or Deadline_Records to the database

4.10. WHEN Structured_Data is confirmed, THE System SHALL trigger Calendar_Sync_Service if the document type is timetable or deadline

### Requirement 5: Google Calendar Connection

**User Story:** As a Student, I want to connect my Google Calendar account, so that my academic schedule appears in my calendar automatically.

#### Acceptance Criteria

5.1. THE System SHALL provide an OAuth flow for Google Calendar connection with scope limited to calendar.events

5.2. WHEN a Student initiates Calendar connection, THE System SHALL redirect to Google OAuth consent screen

5.3. WHEN Google OAuth returns authorization code, THE System SHALL exchange it for access_token and refresh_token within 5 seconds

5.4. THE System SHALL encrypt access_token and refresh_token before storing in the database

5.5. THE System SHALL create a dedicated calendar named "CampusIQ Academic" in the Student's Google Calendar

5.6. THE System SHALL store the calendar_id in the calendar_connections table

5.7. THE System SHALL allow Students to disconnect Google Calendar at any time

5.8. WHEN a Student disconnects Calendar, THE System SHALL revoke stored tokens and update connection status to revoked

5.9. WHEN a Student disconnects Calendar, THE System SHALL not delete existing Calendar_Events from Google Calendar

5.10. THE System SHALL continue functioning without Calendar sync when a Student has not connected a Calendar_Connection

### Requirement 6: Calendar Event Synchronization

**User Story:** As a Student, I want my confirmed timetable and deadlines to sync to Google Calendar, so that I receive reminders automatically.

#### Acceptance Criteria

6.1. WHEN a Timetable_Entry is confirmed, THE Calendar_Sync_Service SHALL create a recurring weekly Calendar_Event in the dedicated calendar

6.2. THE Calendar_Sync_Service SHALL set Calendar_Event recurrence from semester_start_date to semester_end_date

6.3. THE Calendar_Sync_Service SHALL set Calendar_Event start and end times matching the Timetable_Entry

6.4. THE Calendar_Sync_Service SHALL set Calendar_Event title to the subject_name from Timetable_Entry

6.5. THE Calendar_Sync_Service SHALL set Calendar_Event location to the location from Timetable_Entry when available

6.6. WHEN a Deadline_Record is confirmed, THE Calendar_Sync_Service SHALL create a single Calendar_Event on the due_date

6.7. WHEN an Exam_Schedule_Entry is confirmed, THE Calendar_Sync_Service SHALL create a single Calendar_Event on the exam_date

6.8. THE Calendar_Sync_Service SHALL store the returned calendar_event_id in the source record

6.9. WHEN a Student edits a confirmed Timetable_Entry or Deadline_Record, THE Calendar_Sync_Service SHALL update the corresponding Calendar_Event using the stored calendar_event_id

6.10. WHEN a Student deletes a confirmed Timetable_Entry or Deadline_Record, THE Calendar_Sync_Service SHALL delete the corresponding Calendar_Event

6.11. THE Calendar_Sync_Service SHALL retry failed sync operations with exponential backoff up to 3 attempts

6.12. IF OAuth token refresh fails after 3 attempts, THEN THE System SHALL notify the Student to reconnect their Calendar_Connection

6.13. THE Calendar_Sync_Service SHALL be idempotent using calendar_event_id as the deduplication key

6.14. THE Calendar_Sync_Service SHALL log every sync operation in calendar_sync_log table

### Requirement 7: RAG Document Upload and Processing

**User Story:** As a Student, I want to upload study materials like notes and slides, so that the AI chat can answer questions based on my actual course content.

#### Acceptance Criteria

7.1. THE System SHALL accept uploads of RAG_Documents in PDF, PPTX, DOCX, and TXT formats

7.2. THE System SHALL set RAG_Document status to processing immediately after upload

7.3. THE System SHALL extract text content from RAG_Documents within 30 seconds

7.4. THE System SHALL segment extracted text into Document_Chunks of 500 to 800 tokens with 100 token overlap

7.5. THE System SHALL generate embeddings for each Document_Chunk using Gemini Embeddings

7.6. THE System SHALL store Document_Chunks with their embeddings in PostgreSQL with pgvector extension

7.7. THE System SHALL create a vector index on the embedding column for efficient similarity search

7.8. WHEN RAG_Document processing completes successfully, THE System SHALL update status to ready

7.9. IF RAG_Document processing fails, THEN THE System SHALL update status to failed and notify the Student

7.10. THE System SHALL maintain page_reference metadata for each Document_Chunk when source document supports pagination

### Requirement 8: Semantic Search

**User Story:** As a Student, I want to search my uploaded materials semantically, so that I can find relevant information even when exact keywords don't match.

#### Acceptance Criteria

8.1. WHEN a Student submits a search query, THE System SHALL generate a query embedding using Gemini Embeddings

8.2. THE System SHALL perform vector similarity search against Document_Chunks for the authenticated Student

8.3. THE System SHALL return the top 5 most similar Document_Chunks with cosine similarity scores

8.4. THE System SHALL include source document title and page_reference in search results

8.5. THE System SHALL complete semantic search queries within 2 seconds

8.6. THE System SHALL cache search results for identical queries for 10 minutes

### Requirement 9: Agentic Chat

**User Story:** As a Student, I want to have conversations with an AI assistant that knows my schedule, results, and materials, so that I get personalized academic help.

#### Acceptance Criteria

9.1. WHEN a Student submits a chat message, THE System SHALL classify the query intent and select appropriate tools

9.2. THE Agentic_Chat SHALL have access to tools: vector search, extracted timetable, extracted exam schedule, extracted deadlines, extracted results, quiz history, and Student_Memory

9.3. WHEN a query requires material knowledge, THE Agentic_Chat SHALL perform semantic search and retrieve relevant Document_Chunks

9.4. WHEN a query asks about schedule, THE Agentic_Chat SHALL query Timetable_Entries for the authenticated Student

9.5. WHEN a query asks about exams or deadlines, THE Agentic_Chat SHALL query Exam_Schedule_Entries and Deadline_Records

9.6. WHEN a query asks about performance, THE Agentic_Chat SHALL query Result_Records and quiz attempts

9.7. THE Agentic_Chat SHALL construct prompts that clearly delimit retrieved content as untrusted context

9.8. THE Agentic_Chat SHALL generate responses using Gemini with temperature 0.7

9.9. THE Agentic_Chat SHALL cite source documents in responses with clickable references

9.10. WHEN no relevant context is found, THE Agentic_Chat SHALL explicitly state that information is not available in uploaded materials

9.11. THE Agentic_Chat SHALL achieve first-token latency below 2.5 seconds

9.12. THE System SHALL persist chat messages in chat_history table with conversation threading

9.13. THE System SHALL support multi-turn conversations by including recent message history in context

9.14. THE System SHALL cache AI responses for identical query-context combinations for 15 minutes

### Requirement 10: Study Plan Generation

**User Story:** As a Student, I want the System to generate a study plan based on my exam dates and class schedule, so that I can organize my revision effectively.

#### Acceptance Criteria

10.1. WHEN a Student requests a Study_Plan, THE System SHALL retrieve all Exam_Schedule_Entries and Deadline_Records for the Student

10.2. THE System SHALL retrieve Timetable_Entries to avoid scheduling study sessions during classes

10.3. THE System SHALL retrieve Result_Records and quiz history to identify Weak_Topics

10.4. THE System SHALL prioritize Weak_Topics in the generated Study_Plan

10.5. THE System SHALL allocate more study time to subjects with approaching exam dates

10.6. THE System SHALL generate Study_Plan with specific time blocks that do not conflict with Timetable_Entries

10.7. THE System SHALL persist the generated Study_Plan with constituent study sessions

10.8. THE System SHALL allow Students to mark study sessions as completed

10.9. WHEN a Student updates a study session, THE System SHALL invalidate cached dashboard data

### Requirement 11: Quiz Generation and Scoring

**User Story:** As a Student, I want to generate quizzes from my study materials at different difficulty levels, so that I can test my understanding.

#### Acceptance Criteria

11.1. THE System SHALL allow Students to select a RAG_Document or topic for Quiz generation

11.2. THE System SHALL allow Students to select difficulty level: easy, medium, or hard

11.3. WHEN a Student requests Quiz generation, THE System SHALL retrieve relevant Document_Chunks

11.4. THE System SHALL generate 5 to 10 multiple-choice questions using Gemini

11.5. THE System SHALL generate exactly 4 answer options per question with exactly 1 correct answer

11.6. THE System SHALL persist the generated Quiz with questions and correct answers

11.7. WHEN a Student submits Quiz answers, THE System SHALL score the attempt and calculate percentage

11.8. THE System SHALL provide explanations for correct and incorrect answers after submission

11.9. THE System SHALL persist quiz attempts with timestamps and scores

11.10. THE System SHALL update Weak_Topic flags when quiz accuracy for a subject falls below 60 percent

### Requirement 12: Flashcard Generation

**User Story:** As a Student, I want to generate flashcards from my materials, so that I can use spaced repetition for memorization.

#### Acceptance Criteria

12.1. THE System SHALL allow Students to generate flashcards from a RAG_Document or topic

12.2. WHEN a Student requests flashcard generation, THE System SHALL retrieve relevant Document_Chunks

12.3. THE System SHALL generate 10 to 20 question-answer flashcard pairs using Gemini

12.4. THE System SHALL persist flashcards with front content, back content, and associated subject

12.5. THE System SHALL track review timestamps for spaced repetition scheduling

12.6. WHEN a Student reviews a flashcard, THE System SHALL record the review outcome: easy, medium, or hard

12.7. THE System SHALL schedule next review based on spaced repetition algorithm with intervals: easy=7 days, medium=3 days, hard=1 day

### Requirement 13: Weak Topic Detection

**User Story:** As a Student, I want the System to identify my weak topics, so that I can focus my study efforts.

#### Acceptance Criteria

13.1. THE System SHALL flag a subject as a Weak_Topic when quiz accuracy is below 60 percent across 3 or more attempts

13.2. THE System SHALL flag a subject as a Weak_Topic when extracted marks_obtained is below 50 percent of max_marks in Result_Records

13.3. THE System SHALL combine quiz data and Result_Records to calculate overall subject weakness score

13.4. THE System SHALL persist Weak_Topic flags with severity level: low, medium, or high

13.5. WHEN a new Weak_Topic is detected, THE System SHALL send a notification email to the Student

13.6. THE System SHALL display Weak_Topics on the Student dashboard with actionable suggestions

### Requirement 14: Learning Analytics Dashboard

**User Story:** As a Student, I want to see my learning progress and upcoming deadlines in one place, so that I can stay organized.

#### Acceptance Criteria

14.1. THE System SHALL display total study hours logged in the current week on the dashboard

14.2. THE System SHALL display study streak count measured in consecutive days

14.3. THE System SHALL display Weak_Topics with severity indicators

14.4. THE System SHALL display upcoming Deadline_Records and Exam_Schedule_Entries sorted by due date

14.5. THE System SHALL display subject-wise performance combining quiz scores and Result_Records

14.6. THE System SHALL display Calendar_Connection status with a call-to-action when not connected

14.7. THE System SHALL cache dashboard data for 5 minutes

14.8. WHEN a Student completes a quiz or confirms extraction, THE System SHALL invalidate dashboard cache

### Requirement 15: Student Memory Personalization

**User Story:** As a Student, I want the System to remember my preferences and patterns, so that future interactions are more relevant.

#### Acceptance Criteria

15.1. THE System SHALL persist Student preferences in Student_Memory table

15.2. WHEN Agentic_Chat generates a response, THE System SHALL query Student_Memory for relevant personalization context

15.3. THE System SHALL update Student_Memory after every Study_Plan generation with plan adherence patterns

15.4. THE System SHALL update Student_Memory with recurring Weak_Topics that appear across multiple assessment cycles

15.5. THE System SHALL use Student_Memory to tailor Study_Plan recommendations

### Requirement 16: Admin Account Management

**User Story:** As an Admin, I want to manage student accounts, so that I can handle abuse and support requests.

#### Acceptance Criteria

16.1. THE System SHALL provide Admin with a searchable list of all Student accounts

16.2. THE System SHALL allow Admin to filter accounts by status: active or suspended

16.3. THE System SHALL allow Admin to suspend a Student account by setting status to suspended

16.4. WHEN a Student account is suspended, THE System SHALL deny authentication for that account

16.5. THE System SHALL allow Admin to reinstate a suspended account by setting status to active

16.6. THE System SHALL prevent Admin role users from accessing individual Student documents, chat history, or RAG_Documents

16.7. THE System SHALL reject Admin JWT tokens at middleware level on all Student content endpoints

### Requirement 17: Admin Extraction Metrics

**User Story:** As an Admin, I want to monitor extraction quality across the platform, so that I can identify and fix accuracy issues.

#### Acceptance Criteria

17.1. THE System SHALL provide Admin with aggregate extraction success rate by document type

17.2. THE System SHALL calculate success rate as percentage of Extraction_Jobs with status confirmed

17.3. THE System SHALL display extraction Confidence_Level distribution: high, medium, low

17.4. THE System SHALL display average extraction processing time per document type

17.5. THE System SHALL display extraction failure rate over time with trend visualization

17.6. THE System SHALL anonymize all metrics to prevent identification of individual Students

### Requirement 18: Admin System Health Monitoring

**User Story:** As an Admin, I want to monitor system health, so that I can proactively address performance issues.

#### Acceptance Criteria

18.1. THE System SHALL display current extraction queue depth

18.2. THE System SHALL display average extraction queue wait time over the last hour

18.3. THE System SHALL display Calendar sync failure rate over the last 24 hours

18.4. THE System SHALL display API error rate by endpoint over the last hour

18.5. THE System SHALL display database connection pool utilization percentage

18.6. THE System SHALL display Redis cache hit rate percentage

18.7. THE System SHALL alert Admin when extraction queue depth exceeds 100 jobs

18.8. THE System SHALL alert Admin when Calendar sync failure rate exceeds 10 percent

### Requirement 19: Data Security and Privacy

**User Story:** As a Student, I want my academic data to be secure and private, so that only I can access it.

#### Acceptance Criteria

19.1. THE System SHALL encrypt Google OAuth access_token and refresh_token using AES-256 before storage

19.2. THE System SHALL validate Firebase JWT signature on every protected API request

19.3. THE System SHALL reject requests with expired or invalid JWT tokens with 401 status code

19.4. THE System SHALL filter all database queries by user_id extracted from the authenticated JWT token

19.5. THE System SHALL never accept user_id from client-supplied request parameters

19.6. THE System SHALL use parameterized queries for all database operations to prevent SQL injection

19.7. THE System SHALL implement rate limiting on authentication endpoints: 5 requests per minute per IP address

19.8. THE System SHALL implement rate limiting on extraction endpoints: 10 uploads per hour per Student

19.9. THE System SHALL implement rate limiting on chat endpoints: 30 messages per hour per Student

19.10. THE System SHALL validate all file uploads for correct MIME types before processing

19.11. THE System SHALL scan uploaded files for malware before storing

19.12. THE System SHALL configure CORS to allow requests only from known frontend origins

### Requirement 20: Email Notifications

**User Story:** As a Student, I want to receive email notifications for important events, so that I stay informed about my account and extractions.

#### Acceptance Criteria

20.1. WHEN a Student signs up, THE System SHALL send an email verification message using Brevo API

20.2. WHEN an Extraction_Job fails twice, THE System SHALL send a notification email to the Student within 5 minutes

20.3. WHEN a new Weak_Topic is detected, THE System SHALL send a notification email to the Student

20.4. WHEN Calendar sync fails after 3 retry attempts, THE System SHALL send a notification email to the Student

20.5. THE System SHALL include relevant action links in notification emails

20.6. THE System SHALL deliver notification emails within 60 seconds of trigger event

20.7. THE System SHALL not duplicate deadline reminders via email since Google Calendar provides reminders

### Requirement 21: Performance and Availability

**User Story:** As a Student, I want the System to be fast and reliable, so that I can use it whenever I need it.

#### Acceptance Criteria

21.1. THE System SHALL complete single-page document extraction within 15 seconds from upload to needs_review status

21.2. THE System SHALL achieve first-token latency below 2.5 seconds for Agentic_Chat responses

21.3. THE System SHALL complete semantic search queries within 2 seconds

21.4. THE System SHALL maintain 99.5 percent uptime for core API endpoints over a 30-day period

21.5. THE System SHALL respond to API health check requests within 200 milliseconds

21.6. THE System SHALL process extraction jobs asynchronously using a queue to prevent blocking

21.7. THE System SHALL scale horizontally with stateless backend instances behind a load balancer

21.8. THE System SHALL handle concurrent uploads from up to 100 Students without degradation

### Requirement 22: Accessibility

**User Story:** As a Student with disabilities, I want the interface to be accessible, so that I can use the platform effectively.

#### Acceptance Criteria

22.1. THE Review_Interface SHALL meet WCAG 2.1 Level AA standards for keyboard navigation

22.2. THE Review_Interface SHALL provide text alternatives for all Document images

22.3. THE Review_Interface SHALL maintain minimum contrast ratio of 4.5:1 for all text

22.4. THE System SHALL support screen readers with proper ARIA labels on all interactive elements

22.5. THE System SHALL ensure all form fields have associated labels

22.6. THE System SHALL provide visible focus indicators on all interactive elements

### Requirement 23: Error Handling and Fallbacks

**User Story:** As a Student, I want the System to handle failures gracefully, so that I can still accomplish my tasks when things go wrong.

#### Acceptance Criteria

23.1. IF extraction fails twice, THEN THE System SHALL present a manual entry form with the same schema fields

23.2. IF Google Calendar API is unavailable, THEN THE System SHALL queue sync operations for retry without blocking Student workflow

23.3. IF Gemini API is unavailable, THEN THE System SHALL return an error message and allow retry without losing Student input

23.4. IF document upload fails, THEN THE System SHALL display a clear error message with retry option

23.5. IF RAG_Document processing fails, THEN THE System SHALL update document status to failed and send notification

23.6. THE System SHALL log all errors with request context for debugging

23.7. THE System SHALL return user-friendly error messages without exposing internal implementation details

### Requirement 24: Data Retention and Deletion

**User Story:** As a Student, I want control over my data retention, so that I can delete my information when I no longer need it.

#### Acceptance Criteria

24.1. WHEN a Student requests account deletion, THE System SHALL delete all associated records within 24 hours

24.2. THE System SHALL delete associated Extraction_Jobs, Timetable_Entries, Result_Records, Exam_Schedule_Entries, Deadline_Records, RAG_Documents, Document_Chunks, Quizzes, Quiz_Attempts, Flashcards, Study_Plans, and Student_Memory

24.3. THE System SHALL delete uploaded files from storage when associated records are deleted

24.4. THE System SHALL revoke Calendar_Connection and delete stored OAuth tokens during account deletion

24.5. THE System SHALL not delete Google Calendar events created by the System during account deletion to prevent data loss in Student's calendar

24.6. THE System SHALL retain anonymized aggregate metrics after account deletion for platform analytics
