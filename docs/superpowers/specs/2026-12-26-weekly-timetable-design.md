# Weekly timetable: design

Status: approved 2026-12-26

## Intent

Students upload the weekly timetable sheet their college issues. CampusIQ should read it correctly and show it back as a weekly grid. Some slots are shared: electives (`CSY/DAS/APM`) and lab batches (`CCL (I1) / NSL (I2)`). Each student attends only one option, so only their own classes are saved. The grid, Google Calendar and study plan then match what they attend.

## Goals

- The Timetable tab shows each semester as a grid: days down the side, times across the top.
- A sheet with merged cells, short codes and a course/teacher legend is read into full subject names, teachers and rooms.
- The student answers each elective or batch question once, on the review screen.

## Non-goals

- Switching electives after saving. The student edits those classes or uploads the sheet again.
- Storing short codes, course codes or the class advisor's details.
- Showing the teacher in Google Calendar, chat or the study planner.

## Must not happen

- A shared slot is saved as `CSY/DAS/APM`, or an elective the student doesn't take is saved.
- A class is dropped without the student seeing it.

## Approaches

- **A. Read every option, choose on the review screen (picked).** Choices can be checked against the image, and everything downstream still works from ordinary classes. Switching electives later is manual.
- **B. Enter electives and batch before upload.** Least code, but a wrong pick by the AI is a silently missing class.
- **C. Save all options and filter when reading.** Easy switching later, but the calendar, planner, chat and dashboard would each need the filter.

## Design

### Reading the sheet

`backend/src/config/gemini.js`, `backend/src/services/extractionSchemas.js`

Timetable entries gain three optional fields: `teacher`, `group` and `choice`. A shared slot becomes one entry per option:

```json
{"day_of_week":"Tuesday","start_time":"09:10","end_time":"10:10","subject_name":"Cyber Security","teacher":"Ms. A. Iyer","group":"PE-II","choice":"CSY"}
{"day_of_week":"Thursday","start_time":"11:10","end_time":"12:50","subject_name":"Cloud Computing and Virtualization Lab","location":"1208-B","group":"Lab batch","choice":"I1"}
```

The prompt will tell the model to:

- return a merged cell as one entry covering all its periods;
- copy codes exactly as printed and return the legend separately. The server (`timetableCodes.js`) then fills in the names, splits any shared cell the model left combined, and keeps any code the legend doesn't list, because in testing the model guessed names for those;
- match options to teachers by position, and use the room for that batch;
- use the same `group` and `choice` text everywhere the same decision applies;
- skip recess and lunch.

Reading may take up to 75 seconds per model, because the main model needed about a minute for the sample sheet.

`group` and `choice` must appear together. They exist only in the extracted data. The confirm schema accepts `teacher` but not the other two, so they are never saved.

### Choosing

`frontend/src/pages/student/Extraction.tsx`, `ExtractionForm.tsx`, `extractionFields.ts`

- A "Your choices" section sits above the class list, with one question per group.
- An option shows its subject name when it always means one subject (electives), and otherwise its code (batches).
- Each question also has "None of these", which leaves that group's classes out.
- Every question must be answered before saving. A group with only one option isn't asked about and is treated as an ordinary class.
- The class list shows ordinary classes plus those for the chosen options. All stay editable, and only these are sent.

### Saving

- `timetable_entries` gains a nullable `teacher VARCHAR(255)`, added with `ADD COLUMN IF NOT EXISTS`. Existing classes are unaffected.
- `teacher` is added to the confirm step and to the schedule API's list, create and update. It can be edited wherever a class can.

### Weekly grid

`frontend/src/pages/student/Schedule.tsx`, plus a new `WeeklyGrid.tsx`

- Replaces the class list inside each semester card. "Change dates" and "Delete timetable" stay.
- Columns come from the saved start and end times. A class covering several periods is one wide block. A time when no day has a class is a narrow break column.
- Monday to Saturday are always shown, and Sunday only if it has a class.
- A block shows subject, teacher and room. Clicking it opens the existing edit window, which gains a Delete button.
- Classes that overlap are stacked in the same block, so none is hidden.
- On phones, a day picker opens on today and lists that day's classes in order.

## Testing

- **Backend:** shared slots pass extraction; `group` without `choice` is rejected; `teacher` is saved, listed, edited and cleared; `group` and `choice` are not saved; older confirm payloads without `teacher` still work.
- **Frontend:** there is no test runner, so type-check, lint, and check the review screen and grid in a browser at desktop and phone widths.
- **Real sheet:** upload the sample timetable once with the real AI model. For I1, expect Cloud lab on Thursday, Rust lab on Friday and Security lab on Saturday. This needs a signed-in student account.

## Left to the builder

Colours, spacing, exact wording, and how the grid columns are calculated.
