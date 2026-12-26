// ==================== User & Auth Types ====================

export type UserRole = 'student' | 'admin';
export type UserStatus = 'active' | 'suspended';

export interface User {
  id: string;
  firebaseUid?: string;
  email: string;
  name?: string;
  fullName?: string;
  role: UserRole;
  status?: UserStatus;
  isActive?: boolean;
  createdAt: string;
  updatedAt?: string;
  lastLogin?: string;
}

export interface AuthResponse {
  user: User;
  sessionToken: string;
}

// ==================== Extraction Types ====================

export type DocumentType = 'timetable' | 'result' | 'exam_schedule' | 'deadline' | 'notes';
export type ExtractionStatus = 'pending' | 'processing' | 'needs_review' | 'confirmed' | 'failed';
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ExtractionJob {
  id: string;
  userId: string;
  status: ExtractionStatus;
  documentType: DocumentType;
  sourceFilePath: string;
  confidence?: ConfidenceLevel;
  rawExtraction?: any;
  error?: string;
  /** Set on upload when the type couldn't be detected; no job is created. */
  needsManualClassification?: boolean;
  detectedType?: DocumentType | null;
  createdAt: string;
  confirmedAt?: string;
}

// Extraction Schemas
export interface TimetableEntry {
  day_of_week: string;
  start_time: string;
  end_time: string;
  subject_name: string;
  teacher?: string;
  location?: string;
  /** Set on slots where students attend different classes: the decision, and this entry's option. */
  group?: string;
  choice?: string;
}

export interface TimetableExtraction {
  entries: TimetableEntry[];
  confidence: ConfidenceLevel;
}

export interface ResultSubject {
  subject_name: string;
  marks_obtained: number;
  max_marks: number;
}

export interface ResultExtraction {
  exam_label: string;
  subjects: ResultSubject[];
  confidence: ConfidenceLevel;
}

export interface ExamScheduleItem {
  subject_name: string;
  exam_date: string;
  start_time: string;
  location?: string;
}

export interface ExamScheduleExtraction {
  exams: ExamScheduleItem[];
  confidence: ConfidenceLevel;
}

export interface DeadlineItem {
  title: string;
  due_date: string;
  subject_name?: string;
  description?: string;
}

export interface DeadlineExtraction {
  deadlines: DeadlineItem[];
  confidence: ConfidenceLevel;
}

// Confirmed/Persisted Records
export interface TimetableRecord {
  id: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  subjectName: string;
  teacher: string | null;
  location: string | null;
  semesterStartDate: string;
  semesterEndDate: string;
  calendarEventId: string | null;
  createdAt: string;
}

export interface ExamRecord {
  id: string;
  subjectName: string;
  examDate: string;
  startTime: string | null;
  location: string | null;
  calendarEventId: string | null;
  createdAt: string;
}

export interface ResultRecord {
  id: string;
  userId: string;
  examLabel: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  percentage: number;
  createdAt: string;
}

export interface DeadlineRecord {
  id: string;
  title: string;
  dueDate: string;
  subjectName: string | null;
  type: 'assignment' | 'project' | 'exam' | 'other' | null;
  description: string | null;
  calendarEventId: string | null;
  createdAt: string;
}

export interface ScheduleRecords {
  timetable: TimetableRecord;
  exams: ExamRecord;
  deadlines: DeadlineRecord;
}

export type ScheduleKind = keyof ScheduleRecords;

// ==================== Calendar Types ====================

/** expired: Google no longer accepts our access, so the student must reconnect. */
export interface CalendarSummary {
  /** Whether this server has Google credentials. */
  configured: boolean;
  status: 'disconnected' | 'active' | 'expired';
}

export interface CalendarStatus extends CalendarSummary {
  // Present once connected
  calendarName?: string;
  timezone?: string;
  connectedAt?: string;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  syncing?: boolean;
  /** Changes not yet in Google Calendar. */
  pending?: number;
}

export interface CalendarSyncResult {
  eventsCreated: number;
  eventsUpdated: number;
  eventsDeleted: number;
  eventsFailed: number;
}

// ==================== Document (RAG) Types ====================

export type DocumentFileType = 'pdf' | 'pptx' | 'docx' | 'txt';
export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface Document {
  id: string;
  userId: string;
  title: string;
  fileType: DocumentFileType;
  status: DocumentStatus;
  uploadedAt: string;
  chunkCount?: number;
  errorMessage?: string;
}

export interface SearchResult {
  documentId: string;
  documentTitle: string;
  chunkContent: string;
  pageReference?: number;
  similarity: number;
}

// ==================== Chat Types ====================

export type MessageRole = 'user' | 'assistant';

export interface Citation {
  number: number;
  documentId: string;
  documentTitle: string;
  pageReference?: number;
  snippet: string;
}

export interface SuggestedAction {
  label: string;
  action: string;
  params?: Record<string, any>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  citations?: Citation[];
  timestamp: string;
}

export interface ChatResponse {
  conversationId: string;
  response: string;
  citations?: Citation[];
  toolsUsed?: string[];
  suggestedActions?: SuggestedAction[];
}

// ==================== Study Planner Types ====================

export interface StudySession {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  duration: number;
  subject: string;
  topic: string | null;
  priority: 'low' | 'medium' | 'high';
  isWeak: boolean;
  completed: boolean;
}

export interface StudyPlan {
  id: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  totalSessions: number;
  completedSessions: number;
  sessions: StudySession[];
  /** Subjects due within the plan that got no session; only on the generate response. */
  unscheduled?: string[];
}

export interface StudyPlanOptions {
  endDate?: string;
  hoursPerDay: number;
  dayStart: string;
  dayEnd: string;
}

// ==================== Quiz Types ====================

export type QuizDifficulty = 'easy' | 'medium' | 'hard';
export type QuizStatus = 'pending' | 'completed';

export interface QuizQuestion {
  id: string;
  questionText: string;
  options: string[];
}

export interface QuizResult {
  questionId: string;
  questionText: string;
  options: string[];
  /** null when left unanswered */
  selectedAnswer: number | null;
  correctAnswer: number;
  isCorrect: boolean;
  explanation: string;
}

export interface QuizSummary {
  id: string;
  title: string;
  subject: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  status: QuizStatus;
  score: number | null;
  percentage: number | null;
  createdAt: string;
  submittedAt: string | null;
}

export interface Quiz extends QuizSummary {
  questions: QuizQuestion[];
  /** Present once submitted. */
  results?: QuizResult[];
  /** Names of all weak subjects; present on the submit response. */
  weakTopics?: string[];
}

export interface QuizAnswer {
  questionId: string;
  selectedAnswer: number;
}

/** What to generate from: a document, a topic, or a topic within a document. */
export interface StudySource {
  documentId?: string;
  topic?: string;
  subject?: string;
}

// ==================== Flashcard Types ====================

export type FlashcardOutcome = 'easy' | 'medium' | 'hard';

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  due: boolean;
  outcome: FlashcardOutcome | null;
  nextReviewDate: string;
}

export interface FlashcardDeck {
  id: string;
  title: string;
  subject: string;
  cardCount: number;
  cardsToReview: number;
  masteredCards: number;
  createdAt: string;
  lastReviewedAt: string | null;
}

export interface FlashcardDeckDetail extends FlashcardDeck {
  cards: Flashcard[];
}

// ==================== Analytics Types ====================

export interface WeakSubject {
  subject: string;
  severity: 'low' | 'medium' | 'high';
  source: 'quiz' | 'result' | 'combined';
  quizAccuracy: number | null;
  resultPercentage: number | null;
  score: number;
}

/** Dates are YYYY-MM-DD and times HH:MM, already in the student's time zone. */
export interface ScheduleItem {
  kind: 'class' | 'study';
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  detail: string | null;
  location: string | null;
}

export interface UpcomingItem {
  id: string;
  kind: 'exam' | 'deadline';
  title: string;
  subject: string | null;
  date: string;
  time: string | null;
  daysLeft: number;
}

export interface RecentExtraction {
  id: string;
  fileName: string;
  documentType: DocumentType;
  status: ExtractionStatus;
  uploadedAt: string;
}

export interface SubjectPerformance {
  subject: string;
  quizAverage: number | null;
  examAverage: number | null;
}

export interface DashboardAnalytics {
  today: string;
  streak: { current: number; longest: number };
  week: {
    minutes: number;
    lastWeekMinutes: number;
    /** Monday to Sunday */
    days: { date: string; minutes: number; active: boolean }[];
  };
  schedule: ScheduleItem[];
  upcoming: UpcomingItem[];
  weakTopics: WeakSubject[];
  subjectPerformance: SubjectPerformance[];
  recentExtractions: RecentExtraction[];
  calendar: CalendarSummary;
}

// ==================== Admin Types ====================

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt?: string;
}

export interface Pagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  perPage: number;
}

export interface ExtractionMetrics {
  summary: {
    totalExtractions: number;
    successfulExtractions: number;
    failedExtractions: number;
    successRate: number;
  };
  byDocumentType: Array<{
    documentType: DocumentType;
    totalCount: number;
    successCount: number;
    successRate: number;
    avgConfidence: number;
  }>;
  dailyTrend: Array<{
    date: string;
    totalExtractions: number;
    successRate: number;
  }>;
}

export interface SystemHealth {
  status: 'healthy' | 'degraded' | 'down';
  uptime: number;
  services: {
    [key: string]: {
      status: 'healthy' | 'degraded' | 'down';
      responseTime: number;
    };
  };
  resources: {
    cpu: {
      usage: number;
      cores: number;
    };
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
    disk: {
      used: number;
      total: number;
      percentage: number;
    };
    network: {
      inbound: number;
      outbound: number;
    };
  };
  extractionQueue?: {
    pending: number;
    processing: number;
    avgProcessingTime: number;
  };
  calendarSync?: {
    failureRate: number;
    lastSyncErrors: Array<{
      errorType: string;
      count: number;
      lastOccurrence: string;
    }>;
  };
  apiPerformance?: {
    avgResponseTime: number;
    p95ResponseTime: number;
    errorRate: number;
  };
  database?: {
    connectionPoolUtilization: number;
    activeConnections: number;
    slowQueries: number;
  };
  cache?: {
    hitRate: number;
    memoryUsage: number;
  };
}

export interface SystemStats {
  totalUsers: number;
  activeUsers: number;
  totalExtractions: number;
  extractionsToday: number;
  avgProcessingTime: number;
  systemHealth: number;
  storageUsed: number;
  apiCalls24h: number;
}

export interface ExtractionMetrics {
  total: number;
  successful: number;
  failed: number;
  pending: number;
  avgProcessingTime: number;
  avgConfidenceScore: number;
  totalPages: number;
  totalDocuments: number;
}

// ==================== API Response Types ====================

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  pagination?: Pagination;
}

export interface ApiError {
  code: string;
  message: string;
  details?: any;
}
