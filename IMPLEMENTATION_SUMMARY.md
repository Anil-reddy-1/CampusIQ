# CampusIQ implementation status

The task-by-task record is `.kiro/specs/campusiq-document-extraction/tasks.md`.

## Working

- **Extraction**: upload a JPG, PNG or PDF; type detection; Gemini extraction with one retry; editable review or manual entry; save.
- **Documents**: PDF, PPTX, DOCX and TXT text extraction, chunking, embeddings and semantic search.
- **Chat**: answers from documents, timetable, exams, deadlines, results and quizzes, with citations and saved history.
- **Quizzes**: 5-10 questions from a document or topic, one attempt each, scored with explanations.
- **Flashcards**: 10-20 cards from a document or topic, reviewed after 1, 3 or 7 days (hard, medium, easy).
- **Weak topics**: a subject is weak when its latest quizzes (up to 5, at least 3) average below 60%, or its exam marks are below 50%. Shown on the dashboard.
- **Study plans**: one-hour sessions in free time around classes and exams. Closer exams, deadlines and weak subjects get more. Rule-based, no AI calls. Each student has one plan; replanning keeps completed sessions.
- **Dashboard**: next classes and sessions, exams and deadlines, study time, streak, weak topics, subject performance, recent extractions. Cached for 5 minutes and refreshed when the student's data changes.
- **Schedule**: add, edit or delete classes, exams and deadlines; change the dates of a whole timetable or delete it.
- **Google Calendar sync**: students connect in Settings; confirmed classes, exams and deadlines go one way to a separate "CampusIQ Academic" calendar and follow later edits and deletions. Only tested against a simulated Google so far.

## Not built yet

Student memory,
admin APIs, rate limiting, email, and account deletion. Pages for some of these exist but show sample data.

## Run

```bash
docker compose up --build        # everything
cd backend && npm run dev        # API only; reads backend/.env, then the root .env
cd frontend && npm run dev
```

### Google Calendar setup

1. In a Google Cloud project, enable the Google Calendar API.
2. Set up the OAuth consent screen with the scope `https://www.googleapis.com/auth/calendar.app.created`. While its status is "Testing", add each tester's address; Google ends their access after 7 days and they must reconnect.
3. Create an OAuth client of type "Web application" with the redirect URI `http://localhost:5173/settings/calendar` (in production, your frontend's address + `/settings/calendar`).
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ENCRYPTION_KEY` (`openssl rand -hex 32`) in `.env`, and `CLIENT_URL` in production. Restart the API.

## Test

The API tests need throwaway Postgres and Redis containers:

```bash
docker run -d --name campusiq-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=campusiq_test -p 127.0.0.1:55432:5432 pgvector/pgvector:pg15
docker run -d --name campusiq-test-redis -p 127.0.0.1:56379:6379 redis:7-alpine
cd backend && npm test
```

## API

- `POST /api/extraction/upload`, `GET /api/extraction/:jobId`, `POST /api/extraction/:jobId/confirm`, `POST /api/extraction/:jobId/reject`
- `POST /api/documents/upload`, `GET /api/documents`, `GET /api/documents/:id/status`, `DELETE /api/documents/:id`, `POST /api/documents/search/semantic`
- `POST /api/chat/message`, `GET /api/chat/history`
- `POST /api/quizzes/generate`, `GET /api/quizzes`, `GET /api/quizzes/:id`, `POST /api/quizzes/:id/submit`
- `POST /api/flashcards/generate`, `GET /api/flashcards`, `GET /api/flashcards/:deckId`, `DELETE /api/flashcards/:deckId`, `POST /api/flashcards/:deckId/cards/:cardId/review`
- `POST /api/plans/generate`, `GET /api/plans/current`, `DELETE /api/plans/current`, `PATCH /api/plans/sessions/:sessionId`
- `GET /api/analytics/dashboard`, `GET /api/analytics/weak-topics`
- `GET /api/calendar/status`, `GET /api/calendar/connect`, `POST /api/calendar/callback`, `POST /api/calendar/resync`, `DELETE /api/calendar/disconnect`
- `GET`, `POST`, `PATCH /:id` and `DELETE /:id` on `/api/timetable`, `/api/exams`, `/api/deadlines`
- `PATCH` and `DELETE /api/timetable/terms/:start/:end`
