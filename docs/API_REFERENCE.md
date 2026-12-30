# CampusIQ API Reference

**Base URL:** `/api/v1`

**Authentication:** All protected routes require `Authorization: Bearer <firebase_jwt>` header

**Version:** 1.0.0

---

## Table of Contents

1. [Authentication](#authentication)
2. [Extraction](#extraction)
3. [Google Calendar](#google-calendar)
4. [Timetable Management](#timetable-management)
5. [Results Management](#results-management)
6. [Deadlines Management](#deadlines-management)
7. [Documents (RAG)](#documents-rag)
8. [AI Chat](#ai-chat)
9. [Study Planner](#study-planner)
10. [Quizzes](#quizzes)
11. [Flashcards](#flashcards)
12. [Analytics](#analytics)
13. [Admin](#admin)

---

## Authentication

### Register User Profile

**Endpoint:** `POST /auth/register`

**Purpose:** Create user profile in backend after Firebase signup

**Authentication:** Required (Firebase JWT)

**Request Body:**
```json
{
  "fullName": "string",
  "email": "string",
  "role": "student" | "admin"
}
```

**Response:** `201 Created`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "firebaseUid": "string",
    "email": "string",
    "fullName": "string",
    "role": "student",
    "status": "active",
    "createdAt": "timestamp",
    "updatedAt": "timestamp"
  }
}
```

**Errors:**
- `400` - Validation error (missing fields, invalid role)
- `409` - User already exists
- `401` - Unauthorized (invalid Firebase token)

---

### Create Session

**Endpoint:** `POST /auth/session`

**Purpose:** Exchange verified Firebase token for backend session, retrieve user profile

**Authentication:** Required (Firebase JWT)

**Request Body:**
```json
{
  "token": "string"
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "string",
      "fullName": "string",
      "role": "student",
      "status": "active"
    },
    "sessionToken": "string"
  }
}
```

**Errors:**
- `401` - Invalid or expired token
- `404` - User profile not found (need to register first)

---

## Extraction

### Upload Document for Extraction

**Endpoint:** `POST /extraction/upload`

**Purpose:** Upload image/PDF for structured data extraction (timetable, result, exam schedule, deadline)

**Authentication:** Required

**Request:** `multipart/form-data`
```
file: File (image/jpeg, image/png, application/pdf)
documentType?: "timetable" | "result" | "exam_schedule" | "deadline" (optional, auto-detected if omitted)
```

**Response:** `202 Accepted`
```json
{
  "success": true,
  "data": {
    "extractionJobId": "uuid",
    "status": "pending",
    "documentType": "timetable",
    "sourceFilePath": "string",
    "createdAt": "timestamp"
  }
}
```

**Errors:**
- `400` - Invalid file format or missing file
- `413` - File too large (max 10MB)
- `401` - Unauthorized

---

### Get Extraction Job Status

**Endpoint:** `GET /extraction/:jobId`

**Purpose:** Poll extraction job status and retrieve extracted data for review

**Authentication:** Required

**Response:** `200 OK`

**Status: pending/processing**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "processing",
    "documentType": "timetable",
    "sourceFilePath": "string",
    "createdAt": "timestamp"
  }
}
```

**Status: needs_review**

In a timetable, `group` and `choice` appear only on slots where students attend different classes (electives, lab batches): there is one entry per option. Confirm only the student's own classes; both fields are dropped on confirm.

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "needs_review",
    "documentType": "timetable",
    "sourceFilePath": "string",
    "confidence": "high" | "medium" | "low",
    "rawExtraction": {
      "entries": [
        {
          "day_of_week": "Monday",
          "start_time": "09:00",
          "end_time": "10:00",
          "subject_name": "Data Structures",
          "teacher": "Dr. A. Rao",
          "location": "Room 204",
          "group": "PE-II",
          "choice": "DS"
        }
      ],
      "confidence": "high"
    },
    "createdAt": "timestamp"
  }
}
```

**Status: failed**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "status": "failed",
    "documentType": "timetable",
    "error": "string",
    "createdAt": "timestamp"
  }
}
```

**Errors:**
- `404` - Job not found
- `401` - Unauthorized or not job owner

---

### Confirm Extraction

**Endpoint:** `POST /extraction/:jobId/confirm`

**Purpose:** Confirm (optionally corrected) extracted data, persist to database, trigger Calendar sync if applicable

**Authentication:** Required

**Request Body:**

*For Timetable:*
```json
{
  "entries": [
    {
      "day_of_week": "Monday",
      "start_time": "09:00",
      "end_time": "10:00",
      "subject_name": "Data Structures",
      "teacher": "Dr. A. Rao",
      "location": "Room 204"
    }
  ],
  "semester_start_date": "2024-09-01",
  "semester_end_date": "2024-12-31"
}
```

*For Result:*
```json
{
  "exam_label": "Semester 3 Internal 1",
  "subjects": [
    {
      "subject_name": "Operating Systems",
      "marks_obtained": 42,
      "max_marks": 50
    }
  ]
}
```

*For Exam Schedule:*
```json
{
  "exams": [
    {
      "subject_name": "Database Systems",
      "exam_date": "2024-11-14",
      "start_time": "10:00",
      "location": "Hall A"
    }
  ]
}
```

*For Deadline:*
```json
{
  "deadlines": [
    {
      "title": "DBMS Assignment 2",
      "due_date": "2024-09-20T23:59:00Z",
      "subject_name": "Database Systems",
      "description": "SQL queries and normalization"
    }
  ]
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "message": "Extraction confirmed and synced to calendar",
    "extractionJobId": "uuid",
    "createdRecords": 5,
    "calendarSyncTriggered": true
  }
}
```

**Errors:**
- `400` - Invalid data format or validation error
- `404` - Job not found
- `409` - Job already confirmed
- `401` - Unauthorized

---

### Reject Extraction

**Endpoint:** `POST /extraction/:jobId/reject`

**Purpose:** Discard extraction job without persisting data

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Extraction rejected"
}
```

**Errors:**
- `404` - Job not found
- `401` - Unauthorized

---

## Google Calendar

One-way sync of confirmed classes, exams and deadlines to a calendar named "CampusIQ Academic" in the student's Google account. All endpoints require authentication. The server needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ENCRYPTION_KEY`; without them, connecting and resyncing return `503 CALENDAR_NOT_CONFIGURED`.

### Connection Status

**Endpoint:** `GET /calendar/status`

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "configured": true,
    "status": "active",
    "calendarName": "CampusIQ Academic",
    "timezone": "Asia/Kolkata",
    "connectedAt": "timestamp",
    "lastSyncedAt": "timestamp",
    "lastError": null,
    "syncing": false,
    "pending": 0
  }
}
```

`status` is `disconnected`, `active` or `expired` (Google no longer accepts our access; the student must reconnect). Only `configured` and `status` are present when disconnected. `pending` counts changes not yet in Google.

### Connect

**Endpoint:** `GET /calendar/connect?timezone=Asia/Kolkata`

Returns `{ "url": "https://accounts.google.com/..." }`; send the browser there. The link works once, within 10 minutes, for this student. Class and exam times are placed in `timezone` (default `UTC`).

Google returns the student to the frontend page `/settings/calendar` with `code` and `state` (or `error`).

### Finish Connecting

**Endpoint:** `POST /calendar/callback`

**Request Body:** `{ "code": "...", "state": "..." }`

Exchanges the code, creates (or finds again) the calendar, starts a sync and returns the connection status.

**Errors:**
- `400 CALENDAR_LINK_EXPIRED` - Unknown, used or expired state or code
- `400 CALENDAR_PERMISSION_MISSING` - The student did not allow calendar access
- `502 CALENDAR_CONNECT_FAILED` - Google could not be reached or refused

### Disconnect

**Endpoint:** `DELETE /calendar/disconnect`

Deletes the stored tokens and revokes access at Google. Existing events are kept. Returns `{ "revoked": true }`, or `false` when Google could not be told. `404` when not connected.

### Resync

**Endpoint:** `POST /calendar/resync`

Sends every entry again, replacing changes made in Google, and waits for the result.

**Response:** `200 OK`
```json
{
  "success": true,
  "data": { "eventsCreated": 15, "eventsUpdated": 3, "eventsDeleted": 0, "eventsFailed": 0 }
}
```

**Errors:**
- `404` - Not connected
- `409 CALENDAR_RECONNECT_REQUIRED` - Access has expired

---

## Timetable Management

### List Timetable Entries

**Endpoint:** `GET /timetable`

**Purpose:** Retrieve user's confirmed timetable entries

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "userId": "uuid",
      "dayOfWeek": "Monday",
      "startTime": "09:00",
      "endTime": "10:00",
      "subjectName": "Data Structures",
      "teacher": "Dr. A. Rao",
      "location": "Room 204",
      "semesterStartDate": "2024-09-01",
      "semesterEndDate": "2024-12-31",
      "calendarEventId": "google_event_id",
      "createdAt": "timestamp"
    }
  ]
}
```

---

### Add a Class

**Endpoint:** `POST /timetable`

**Purpose:** Add a class by hand (triggers Calendar sync)

**Request Body:**
```json
{
  "subjectName": "Data Structures",
  "dayOfWeek": "Monday",
  "startTime": "09:00",
  "endTime": "10:00",
  "teacher": "Dr. A. Rao",
  "location": "Room 204",
  "semesterStartDate": "2024-09-01",
  "semesterEndDate": "2024-12-31"
}
```
Required: everything except `teacher` and `location`, which may be null.

**Response:** `201 Created` with the full entry and `calendarSyncTriggered`

---

### Update Timetable Entry

**Endpoint:** `PATCH /timetable/:id`

**Purpose:** Update a timetable entry (triggers Calendar sync update). Send only the fields to change; the full entry is returned.

**Authentication:** Required

**Request Body:**
```json
{
  "startTime": "09:30",
  "location": "Room 305"
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "calendarSyncTriggered": true
  }
}
```

**Errors:**
- `404` - Entry not found
- `401` - Unauthorized

---

### Delete Timetable Entry

**Endpoint:** `DELETE /timetable/:id`

**Purpose:** Delete a timetable entry (triggers Calendar event deletion)

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Entry deleted",
  "data": { "calendarSyncTriggered": true }
}
```

**Errors:**
- `404` - Entry not found
- `401` - Unauthorized

---

### Update or Delete a Whole Timetable

**Endpoints:** `PATCH /timetable/terms/:start/:end`, `DELETE /timetable/terms/:start/:end`

**Purpose:** Change the semester dates of, or delete, every class whose semester runs exactly from `start` to `end` (YYYY-MM-DD)

**Request Body (PATCH):** `{ "semesterStartDate": "2024-09-01", "semesterEndDate": "2024-12-20" }`

**Response:** `200 OK` with `{ "count": 7, "calendarSyncTriggered": true }`

**Errors:**
- `404` - No classes with those dates

---

## Results Management

### List Results

**Endpoint:** `GET /results`

**Purpose:** Retrieve user's extracted results/marksheets

**Authentication:** Required

**Query Parameters:**
- `subject_name` (optional): Filter by subject

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "userId": "uuid",
      "examLabel": "Semester 3 Internal 1",
      "subjectName": "Operating Systems",
      "marksObtained": 42,
      "maxMarks": 50,
      "percentage": 84,
      "createdAt": "timestamp"
    }
  ]
}
```

---

### Update Result

**Endpoint:** `PATCH /results/:id`

**Purpose:** Update a result entry (manual correction)

**Authentication:** Required

**Request Body:**
```json
{
  "marksObtained": 45
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "uuid"
  }
}
```

---

### Delete Result

**Endpoint:** `DELETE /results/:id`

**Purpose:** Delete a result entry

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Result deleted"
}
```

---

## Deadlines Management

### List Deadlines

**Endpoint:** `GET /deadlines`

**Purpose:** Retrieve user's deadlines (exams, assignments)

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "userId": "uuid",
      "type": "assignment",
      "title": "DBMS Assignment 2",
      "subjectName": "Database Systems",
      "dueDate": "2024-09-20T23:59:00Z",
      "description": "SQL queries and normalization",
      "calendarEventId": "google_event_id",
      "createdAt": "timestamp"
    }
  ]
}
```

---

### Add a Deadline

**Endpoint:** `POST /deadlines`

**Purpose:** Add a deadline by hand (triggers Calendar sync)

**Request Body:**
```json
{
  "title": "DBMS Assignment 2",
  "dueDate": "2024-09-20T23:59:00Z",
  "subjectName": "Database Systems",
  "type": "assignment",
  "description": "SQL queries"
}
```
Required: `title` and `dueDate`. The rest may be null.

**Response:** `201 Created` with the full entry and `calendarSyncTriggered`

---

### Update Deadline

**Endpoint:** `PATCH /deadlines/:id`

**Purpose:** Update a deadline (triggers Calendar sync update). Send only the fields to change; the full entry is returned.

**Authentication:** Required

**Request Body:**
```json
{
  "dueDate": "2024-09-25T23:59:00Z",
  "description": "Updated description"
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "calendarSyncTriggered": true
  }
}
```

---

### Delete Deadline

**Endpoint:** `DELETE /deadlines/:id`

**Purpose:** Delete a deadline (triggers Calendar event deletion)

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Entry deleted",
  "data": { "calendarSyncTriggered": true }
}
```

---

## Exams Management

`GET /exams`, `POST /exams`, `PATCH /exams/:id` and `DELETE /exams/:id` work like the deadline endpoints above, with the fields `subjectName`, `examDate` (YYYY-MM-DD), `startTime` (HH:MM or null) and `location`.

---

## Documents (RAG)

### Upload Document

**Endpoint:** `POST /documents/upload`

**Purpose:** Upload document for RAG ingestion (notes, slides, syllabus) - separate from extraction

**Authentication:** Required

**Request:** `multipart/form-data`
```
file: File (pdf, pptx, docx, txt)
title?: string (optional, derived from filename if omitted)
```

**Response:** `202 Accepted`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Operating Systems Notes",
    "fileType": "pdf",
    "status": "processing",
    "uploadedAt": "timestamp"
  }
}
```

**Errors:**
- `400` - Invalid file format
- `413` - File too large (max 25MB)
- `401` - Unauthorized

---

### Get Document Status

**Endpoint:** `GET /documents/:id/status`

**Purpose:** Check document processing status

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Operating Systems Notes",
    "status": "ready" | "processing" | "failed",
    "chunkCount": 45,
    "errorMessage": null
  }
}
```

---

### List Documents

**Endpoint:** `GET /documents`

**Purpose:** Retrieve user's uploaded documents

**Authentication:** Required

**Query Parameters:**
- `status` (optional): Filter by status
- `file_type` (optional): Filter by file type

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "title": "Operating Systems Notes",
      "fileType": "pdf",
      "status": "ready",
      "uploadedAt": "timestamp",
      "chunkCount": 45
    }
  ]
}
```

---

### Delete Document

**Endpoint:** `DELETE /documents/:id`

**Purpose:** Delete document and its embeddings

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Document deleted"
}
```

---

### Semantic Search

**Endpoint:** `POST /search/semantic`

**Purpose:** Perform semantic search across user's documents

**Authentication:** Required

**Request Body:**
```json
{
  "query": "string",
  "topK": 5,
  "documentIds": ["uuid"] // optional, search specific documents
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "results": [
      {
        "documentId": "uuid",
        "documentTitle": "Operating Systems Notes",
        "chunkContent": "string",
        "pageReference": 12,
        "similarity": 0.92
      }
    ]
  }
}
```

---

## AI Chat

### Send Chat Message

**Endpoint:** `POST /chat/message`

**Purpose:** Send message to AI assistant, receive RAG-grounded response with tool calls

**Authentication:** Required

**Request Body:**
```json
{
  "message": "string",
  "conversationId": "uuid" // optional, for multi-turn conversation
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "conversationId": "uuid",
    "response": "string (markdown formatted)",
    "citations": [
      {
        "documentId": "uuid",
        "documentTitle": "Operating Systems Notes",
        "pageReference": 12,
        "snippet": "string"
      }
    ],
    "toolsUsed": ["vector_search", "extracted_timetable"],
    "suggestedActions": [
      {
        "label": "Generate quiz on this topic",
        "action": "generate_quiz",
        "params": { "topic": "Process Scheduling" }
      }
    ]
  }
}
```

**Errors:**
- `400` - Invalid request
- `429` - Rate limit exceeded
- `401` - Unauthorized

---

### Get Chat History

**Endpoint:** `GET /chat/history`

**Purpose:** Retrieve conversation history

**Authentication:** Required

**Query Parameters:**
- `conversationId` (optional): Get specific conversation
- `limit` (optional): Number of messages (default 50)

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "messages": [
      {
        "id": "uuid",
        "conversationId": "uuid",
        "role": "user" | "assistant",
        "content": "string",
        "citations": [],
        "timestamp": "timestamp"
      }
    ]
  }
}
```

---

## Study Planner

Each student has one plan. Dates are `YYYY-MM-DD` and times `HH:MM`, in the student's time zone.

### Generate Study Plan

**Endpoint:** `POST /plans/generate`

**Purpose:** Plan study sessions around classes, using exams, deadlines and weak topics. Replaces the current plan; completed sessions still count as study time.

**Authentication:** Required

**Request Body:** (all optional)
```json
{
  "endDate": "2024-11-15", // within 90 days; defaults to the last exam or deadline in the next 60
  "hoursPerDay": 3, // 1-8
  "dayStart": "08:00",
  "dayEnd": "21:00",
  "timezone": "Asia/Kolkata" // defaults to UTC
}
```

**Response:** `201 Created`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "startDate": "2024-10-15",
    "endDate": "2024-11-15",
    "createdAt": "timestamp",
    "totalSessions": 25,
    "completedSessions": 0,
    "sessions": [
      {
        "id": "uuid",
        "date": "2024-10-15",
        "startTime": "14:00",
        "endTime": "15:00",
        "duration": 60,
        "subject": "Database Systems",
        "topic": "Revise for the exam on 15 Nov",
        "priority": "low" | "medium" | "high",
        "isWeak": false,
        "completed": false
      }
    ],
    "unscheduled": [] // subjects due in this period that did not fit
  }
}
```

**Errors:**
- `400` - Invalid input
- `401` - Unauthorized
- `422` - No exams, deadlines, weak topics or timetable (`NOTHING_TO_PLAN`), or no free time (`NO_FREE_TIME`)

---

### Get Study Plan

**Endpoint:** `GET /plans/current`

**Authentication:** Required

**Response:** `200 OK` - Same structure without `unscheduled`; `data` is `null` when there is no plan

---

### Update Study Session

**Endpoint:** `PATCH /plans/sessions/:sessionId`

**Purpose:** Mark a session as completed or not

**Authentication:** Required

**Request Body:**
```json
{ "completed": true }
```

**Response:** `200 OK` - The updated session

---

### Delete Study Plan

**Endpoint:** `DELETE /plans/current`

**Purpose:** Delete the plan. Completed sessions still count as study time.

**Authentication:** Required

**Response:** `200 OK`

---

## Quizzes

### Generate Quiz

**Endpoint:** `POST /quizzes/generate`

**Purpose:** Generate AI quiz from uploaded documents or specific topic

**Authentication:** Required

**Request Body:**
```json
{
  "documentId": "uuid", // optional if topic provided
  "topic": "Process Scheduling", // optional if documentId provided
  "subject": "Operating Systems", // optional; detected when omitted
  "difficulty": "easy" | "medium" | "hard",
  "questionCount": 10 // 5-10
}
```

**Response:** `201 Created`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Process Scheduling Quiz",
    "subject": "Operating Systems",
    "difficulty": "medium",
    "questionCount": 10,
    "status": "pending",
    "score": null,
    "percentage": null,
    "submittedAt": null,
    "questions": [
      {
        "id": "uuid",
        "questionText": "What is the purpose of a process scheduler?",
        "options": [
          "To allocate CPU time to processes",
          "To manage memory allocation",
          "To handle I/O operations",
          "To compile programs"
        ]
      }
    ],
    "createdAt": "timestamp"
  }
}
```

**Errors:**
- `400` - Invalid input (need either documentId or topic)
- `404` - Document not found
- `401` - Unauthorized
- `422` - No ready materials (`NO_MATERIALS`, `DOCUMENT_NOT_READY`) or topic not covered (`TOPIC_NOT_COVERED`)
- `503` - Generation failed; try again

---

### Submit Quiz

**Endpoint:** `POST /quizzes/:id/submit`

**Purpose:** Submit quiz answers, receive score and explanations. Each quiz can be submitted once; unanswered questions count as wrong.

**Authentication:** Required

**Request Body:**
```json
{
  "answers": [
    {
      "questionId": "uuid",
      "selectedAnswer": 0
    }
  ]
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "quizId": "uuid",
    "score": 8,
    "totalQuestions": 10,
    "percentage": 80,
    "results": [
      {
        "questionId": "uuid",
        "questionText": "What is the purpose of a process scheduler?",
        "selectedAnswer": 0,
        "correctAnswer": 0,
        "isCorrect": true,
        "explanation": "Process schedulers allocate CPU time to processes based on scheduling algorithms."
      }
    ],
    "weakTopics": ["Operating Systems"], // all the student's weak subjects
    "submittedAt": "timestamp"
  }
}
```

The response also includes the quiz fields returned by Generate Quiz.

**Errors:**
- `409` - Quiz already submitted

---

### List Quizzes

**Endpoint:** `GET /quizzes`

**Purpose:** Retrieve user's quiz history

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "title": "Process Scheduling Quiz",
      "subject": "Operating Systems",
      "difficulty": "medium",
      "questionCount": 10,
      "status": "completed",
      "score": 8,
      "percentage": 80,
      "createdAt": "timestamp",
      "submittedAt": "timestamp"
    }
  ]
}
```

---

### Get Quiz Details

**Endpoint:** `GET /quizzes/:id`

**Purpose:** Retrieve specific quiz with questions (and answers if completed)

**Authentication:** Required

**Response:** `200 OK` - Same structure as generate quiz response, includes answers/explanations if quiz is completed

---

## Flashcards

### Generate Flashcards

**Endpoint:** `POST /flashcards/generate`

**Purpose:** Generate spaced-repetition flashcards from document or topic

**Authentication:** Required

**Request Body:**
```json
{
  "documentId": "uuid", // optional if topic provided
  "topic": "Database Normalization", // optional if documentId provided
  "subject": "DBMS", // optional; detected when omitted
  "cardCount": 15 // 10-20
}
```

**Response:** `201 Created`
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Database Normalization Flashcards",
    "subject": "DBMS",
    "cardCount": 15,
    "cardsToReview": 15,
    "masteredCards": 0,
    "lastReviewedAt": null,
    "cards": [
      {
        "id": "uuid",
        "front": "What is First Normal Form (1NF)?",
        "back": "A relation is in 1NF if all attributes contain only atomic values.",
        "due": true,
        "outcome": null, // last rating
        "nextReviewDate": "2024-09-15T10:00:00Z"
      }
    ],
    "createdAt": "timestamp"
  }
}
```

**Errors:** Same as Generate Quiz

---

### Get Flashcard Deck

**Endpoint:** `GET /flashcards/:deckId`

**Purpose:** Retrieve one deck with its cards

**Authentication:** Required

**Response:** `200 OK` - Same structure as the generate response

---

### List Flashcard Decks

**Endpoint:** `GET /flashcards`

**Purpose:** Retrieve user's flashcard decks

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "title": "Database Normalization Flashcards",
      "cardCount": 15,
      "cardsToReview": 8,
      "masteredCards": 3,
      "createdAt": "timestamp",
      "lastReviewedAt": "timestamp"
    }
  ]
}
```

---

### Review Flashcard

**Endpoint:** `POST /flashcards/:deckId/cards/:cardId/review`

**Purpose:** Record flashcard review with self-assessment (spaced repetition)

**Authentication:** Required

**Request Body:**
```json
{
  "outcome": "hard" | "medium" | "easy" // due again in 1, 3 or 7 days
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "cardId": "uuid",
    "outcome": "medium",
    "nextReviewDate": "2024-09-18T10:00:00Z"
  }
}
```

---

### Delete Flashcard Deck

**Endpoint:** `DELETE /flashcards/:deckId`

**Purpose:** Delete flashcard deck and all cards

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "message": "Flashcard deck deleted"
}
```

---

## Analytics

### Get Weak Topics

**Endpoint:** `GET /analytics/weak-topics`

**Purpose:** Retrieve weak subjects, worst first

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": [
    {
      "subject": "Operating Systems",
      "severity": "low" | "medium" | "high",
      "source": "quiz" | "result" | "combined",
      "quizAccuracy": 45,
      "resultPercentage": null,
      "score": 45
    }
  ]
}
```

---

### Get Dashboard Analytics

**Endpoint:** `GET /analytics/dashboard?timezone=Asia/Kolkata`

**Purpose:** Everything on the student dashboard. Cached for 5 minutes, except `recentExtractions`.

**Authentication:** Required

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "today": "2024-09-18",
    "streak": { "current": 5, "longest": 12 },
    "week": {
      "minutes": 240, // from completed study sessions
      "lastWeekMinutes": 180,
      "days": [{ "date": "2024-09-16", "minutes": 60, "active": true }] // Monday to Sunday
    },
    "schedule": [ // next 6 classes and study sessions within 7 days
      { "kind": "class" | "study", "date": "2024-09-18", "startTime": "10:00", "endTime": "11:00", "title": "Operating Systems", "detail": null, "location": "Room 402" }
    ],
    "upcoming": [ // next 5 exams and deadlines
      { "id": "uuid", "kind": "exam" | "deadline", "title": "DBMS Assignment 2", "subject": "DBMS", "date": "2024-09-20", "time": "23:59", "daysLeft": 2 }
    ],
    "weakTopics": [], // as in Get Weak Topics
    "subjectPerformance": [
      { "subject": "DBMS", "quizAverage": 85, "examAverage": null }
    ],
    "recentExtractions": [
      { "id": "uuid", "fileName": "timetable.png", "documentType": "timetable", "status": "confirmed", "uploadedAt": "timestamp" }
    ]
  }
}
```

---

## Admin

### List Users

**Endpoint:** `GET /admin/users`

**Purpose:** Retrieve all users with search and filter capabilities (admin only)

**Authentication:** Required (admin role)

**Query Parameters:**
- `search` (optional): Search by name or email
- `status` (optional): Filter by status (active, suspended)
- `role` (optional): Filter by role
- `page` (optional): Page number (default 1)
- `limit` (optional): Results per page (default 20)

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "users": [
      {
        "id": "uuid",
        "email": "student@example.com",
        "fullName": "John Doe",
        "role": "student",
        "status": "active",
        "createdAt": "timestamp",
        "lastLoginAt": "timestamp"
      }
    ],
    "pagination": {
      "currentPage": 1,
      "totalPages": 5,
      "totalUsers": 100,
      "perPage": 20
    }
  }
}
```

**Errors:**
- `403` - Forbidden (not admin)
- `401` - Unauthorized

---

### Update User Status

**Endpoint:** `PATCH /admin/users/:id/status`

**Purpose:** Suspend or reinstate a user account (admin only)

**Authentication:** Required (admin role)

**Request Body:**
```json
{
  "status": "active" | "suspended"
}
```

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "userId": "uuid",
    "status": "suspended",
    "updatedAt": "timestamp"
  }
}
```

**Errors:**
- `403` - Forbidden (not admin)
- `404` - User not found
- `401` - Unauthorized

---

### Get Extraction Metrics

**Endpoint:** `GET /admin/extraction-metrics`

**Purpose:** Retrieve aggregate extraction quality metrics (admin only, anonymized)

**Authentication:** Required (admin role)

**Query Parameters:**
- `from_date` (optional): Start date for metrics
- `to_date` (optional): End date for metrics

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "summary": {
      "totalExtractions": 1250,
      "successfulExtractions": 1125,
      "failedExtractions": 125,
      "successRate": 90
    },
    "byDocumentType": [
      {
        "documentType": "timetable",
        "totalCount": 450,
        "successCount": 425,
        "successRate": 94.4,
        "avgConfidence": 0.88
      },
      {
        "documentType": "result",
        "totalCount": 380,
        "successCount": 340,
        "successRate": 89.5,
        "avgConfidence": 0.82
      }
    ],
    "dailyTrend": [
      {
        "date": "2024-09-15",
        "totalExtractions": 45,
        "successRate": 91
      }
    ]
  }
}
```

**Errors:**
- `403` - Forbidden (not admin)
- `401` - Unauthorized

---

### Get System Health

**Endpoint:** `GET /admin/system-health`

**Purpose:** Retrieve system health indicators (admin only)

**Authentication:** Required (admin role)

**Response:** `200 OK`
```json
{
  "success": true,
  "data": {
    "extractionQueue": {
      "pending": 12,
      "processing": 5,
      "avgProcessingTime": 8.5
    },
    "calendarSync": {
      "failureRate": 2.1,
      "lastSyncErrors": [
        {
          "errorType": "token_refresh_failed",
          "count": 3,
          "lastOccurrence": "timestamp"
        }
      ]
    },
    "apiPerformance": {
      "avgResponseTime": 245,
      "p95ResponseTime": 890,
      "errorRate": 0.8
    },
    "database": {
      "connectionPoolUtilization": 45,
      "activeConnections": 18,
      "slowQueries": 2
    },
    "cache": {
      "hitRate": 87.5,
      "memoryUsage": 68
    }
  }
}
```

**Errors:**
- `403` - Forbidden (not admin)
- `401` - Unauthorized

---

## Error Response Format

All error responses follow this structure:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": {} // optional, additional error context
  }
}
```

**Common Error Codes:**
- `UNAUTHORIZED` - 401
- `FORBIDDEN` - 403
- `NOT_FOUND` - 404
- `VALIDATION_ERROR` - 400
- `CONFLICT` - 409
- `INTERNAL_SERVER_ERROR` - 500
- `RATE_LIMIT_EXCEEDED` - 429

---

## Rate Limiting

- **Auth endpoints:** 5 requests per minute per IP
- **Extraction upload:** 10 requests per hour per user
- **Chat message:** 30 requests per minute per user
- **General API:** 100 requests per minute per user

**Rate limit headers:**
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1631234567
```

---

## Pagination

Endpoints that return lists support pagination with these query parameters:
- `page`: Page number (default 1)
- `limit`: Items per page (default 20, max 100)

**Response includes pagination metadata:**
```json
{
  "pagination": {
    "currentPage": 1,
    "totalPages": 5,
    "totalItems": 100,
    "perPage": 20
  }
}
```

---

## Changelog

### v1.0.0 (2024-09-18)
- Initial API specification
- All core endpoints defined
- Authentication via Firebase JWT
- Google Calendar OAuth integration
- Extraction pipeline endpoints
- RAG document management
- AI chat with tool calling
- Study tools (planner, quiz, flashcards)
- Analytics dashboard
- Admin console endpoints

---

**End of API Reference**
