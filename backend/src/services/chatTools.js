const pool = require('../config/db');
const ragService = require('./ragService');
const weakTopicService = require('./weakTopicService');
const { localNow } = require('./studyPlanner');

// Dates and times are formatted in SQL: JS Date conversion would shift DATE columns across timezones.
const DAY_ORDER = `array_position(ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], day_of_week::text)`;

const rows = async (sql, params) => (await pool.query(sql, params)).rows;
const noParameters = { type: 'object', properties: {} };

const TOOLS = {
  vector_search: {
    description: "Search the student's uploaded notes, slides and syllabus by meaning. Returns numbered sources.",
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'A self-contained search query' } },
      required: ['query'],
    },
    run: async ({ query }, { userId, sources }) => {
      if (typeof query !== 'string' || !query.trim()) return [];
      const results = await ragService.semanticSearch(userId, query.trim().slice(0, 1000), 5);
      return results.map((r) => {
        sources.push(r);
        return { source: sources.length, title: r.documentTitle, page: r.pageReference, content: r.chunkContent };
      });
    },
  },
  get_timetable: {
    description: "Get the student's weekly class timetable, with semester dates.",
    parameters: noParameters,
    run: (_, { userId }) => rows(
      `SELECT day_of_week, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
              subject_name, location, semester_start_date::text, semester_end_date::text
       FROM timetable_entries WHERE user_id = $1 ORDER BY ${DAY_ORDER}, start_time LIMIT 200`,
      [userId]
    ),
  },
  get_exam_schedule: {
    description: "Get the student's upcoming exams, soonest first.",
    parameters: noParameters,
    run: (_, { userId, timezone }) => rows(
      `SELECT subject_name, exam_date::text, to_char(start_time, 'HH24:MI') AS start_time, location
       FROM exam_schedule_entries WHERE user_id = $1 AND exam_date >= (NOW() AT TIME ZONE $2)::date
       ORDER BY exam_date, start_time LIMIT 100`,
      [userId, timezone]
    ),
  },
  get_deadlines: {
    description: "Get the student's assignment and project deadlines from the last week onwards, soonest first.",
    parameters: noParameters,
    run: (_, { userId, timezone }) => rows(
      `SELECT title, subject_name, type, description, to_char(due_date AT TIME ZONE $2, 'YYYY-MM-DD HH24:MI') AS due
       FROM deadline_records WHERE user_id = $1 AND due_date >= NOW() - INTERVAL '7 days'
       ORDER BY due_date LIMIT 100`,
      [userId, timezone]
    ),
  },
  get_results: {
    description: "Get the student's exam results, newest first.",
    parameters: noParameters,
    run: (_, { userId }) => rows(
      `SELECT exam_label, subject_name, marks_obtained::float, max_marks::float, percentage::float
       FROM result_records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [userId]
    ),
  },
  get_quiz_history: {
    description: "Get the student's 20 most recent completed quizzes with scores, newest first.",
    parameters: noParameters,
    run: (_, { userId, timezone }) => rows(
      `SELECT q.title, a.subject, q.difficulty, a.score, a.total_questions, a.percentage::float,
              to_char(a.created_at AT TIME ZONE $2, 'YYYY-MM-DD') AS taken_on
       FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id
       WHERE a.user_id = $1 ORDER BY a.created_at DESC LIMIT 20`,
      [userId, timezone]
    ),
  },
  get_weak_topics: {
    description: 'Get the subjects the student is weak in, worst first, based on quiz scores and exam marks.',
    parameters: noParameters,
    run: (_, { userId }) => weakTopicService.list(userId),
  },
  get_study_plan: {
    description: "Get the student's planned study sessions from today onwards, soonest first.",
    parameters: noParameters,
    run: (_, { userId, timezone }) => rows(
      `SELECT scheduled_date::text AS date, to_char(start_time, 'HH24:MI') AS start_time, to_char(end_time, 'HH24:MI') AS end_time,
              subject_name, topic, priority, completed_at IS NOT NULL AS completed
       FROM study_sessions WHERE user_id = $1 AND study_plan_id IS NOT NULL AND scheduled_date >= $2
       ORDER BY scheduled_date, start_time LIMIT 60`,
      [userId, localNow(timezone).date]
    ),
  },
};

const toolDeclarations = Object.entries(TOOLS).map(([name, { description, parameters }]) => ({
  name,
  description,
  // Gemini rejects object schemas that have no properties.
  ...(Object.keys(parameters.properties).length > 0 && { parameters }),
}));

/** Run a tool the model asked for. The student's id comes from the session, never from the model. */
async function runTool(name, args, context) {
  if (!Object.hasOwn(TOOLS, name)) return { error: 'Unknown tool' };
  return TOOLS[name].run(args, context);
}

module.exports = { toolDeclarations, runTool };
