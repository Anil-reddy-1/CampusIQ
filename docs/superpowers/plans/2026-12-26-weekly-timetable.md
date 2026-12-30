# Weekly Timetable Implementation Plan

**Goal:** Read shared-slot timetable sheets, let the student choose their classes on the review screen, and show a weekly grid.
**Spec:** docs/superpowers/specs/2026-12-26-weekly-timetable-design.md
**Execution:** inline, in one session. Not committed: the working tree already holds unrelated uncommitted work.

## Review focus
- Classes that overlap, or start and end at irregular times: all stay visible.
- A group with a single option: not asked, treated as an ordinary class.
- An edited or removed class on the review screen: the right row changes even while other options are hidden.
- "None of these" everywhere, leaving no classes: saving is blocked with a message.
- Classes and confirm payloads from before `teacher` existed: still work.

### Task 1: Backend
Files: `gemini.js`, `extractionSchemas.js`, `extractionService.js`, `createTables.js`, `scheduleService.js`, `schedule.routes.js`, `docs/API_REFERENCE.md`; tests in `extraction.test.js`, `calendar.test.js`, `gemini.test.js`.
- [x] Failing tests: shared slots reach review; `group` without `choice` fails; confirm saves `teacher` and drops `group`/`choice`; teacher can be created, edited, cleared
- [x] `timetable_entries.teacher VARCHAR(255)`; `teacher`, `group`, `choice` in the extraction schema; `teacher` only in the confirm schema and API
- [x] Prompt rules from the spec; full backend suite passes

### Task 2: Choices on the review screen
Files: `extractionFields.ts`, new `choiceGroups.ts`, new `TimetableChoices.tsx`, `ExtractionForm.tsx`, `Extraction.tsx`, `types/index.ts`.
- [x] `choiceGroups(rows)` returns groups with 2+ options; `isAttended(row, groups, answers)` decides which rows show and are sent
- [x] Every question required; hidden rows are neither shown nor sent

### Task 3: Weekly grid
Files: new `weekLayout.ts`, new `WeeklyGrid.tsx`, `Schedule.tsx`, `ScheduleEntryModal.tsx`.
- [x] `layoutWeek(classes)` returns columns, breaks and blocks; overlapping classes share a block
- [x] Desktop grid, phone day view, Delete in the edit window

### Task 4: Verify
- [x] Backend suite, type-check, lint (no new errors), browser check at desktop and phone widths
