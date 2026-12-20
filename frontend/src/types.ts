// Shared TypeScript contracts mirroring the ASP.NET Core API DTOs (camelCase JSON).

export type FormType = 'Quiz' | 'Survey';
export type FormStatus = 'Draft' | 'Scheduled' | 'Published' | 'Paused' | 'Closed' | 'Archived';
export type SessionStatus = 'InProgress' | 'Submitted' | 'Expired' | 'Abandoned';
export type CompanyStatus = 'Active' | 'Suspended' | 'Archived';
export type FieldMode = 'Disabled' | 'Optional' | 'Required';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Sentiment = 'Positive' | 'Neutral' | 'Negative';

export type QuestionType =
  | 'SingleChoice' | 'MultipleChoice' | 'TrueFalse' | 'ShortText' | 'LongText'
  | 'Numeric' | 'RatingScale' | 'LinearScale' | 'YesNo' | 'Dropdown'
  | 'Date' | 'Time' | 'FileUpload' | 'Ranking' | 'Matrix' | 'MultiStatement';

export type ConditionOperator = 'Equals' | 'NotEquals' | 'Contains' | 'GreaterThan' | 'LessThan' | 'IsAnswered' | 'IsNotAnswered';

export type ImportJobStatus =
  | 'Uploaded' | 'Processing' | 'Extracting' | 'Cleaning' | 'Categorizing'
  | 'AwaitingQuestionApproval' | 'AwaitingCategoryApproval' | 'AwaitingAnswerConfiguration'
  | 'AwaitingFinalReview' | 'Completed' | 'Failed';

// ── Auth / Users ──
export interface CompanyMembership {
  companyId: string; companyName: string; companyCode: string; logoUrl?: string | null;
  roleKey: string; roleName: string; status: string;
}
export interface UserInfo {
  id: string; email: string; fullName: string; phoneNumber?: string | null; isSuperAdmin: boolean;
  activeCompanyId?: string | null; activeRoleKey?: string | null; permissions: string[]; companies: CompanyMembership[];
  restrictedFormId?: string | null;
}
export interface AuthResponse { accessToken: string; refreshToken: string; expiresAt: string; user: UserInfo; }
export interface AssignmentDto { companyId: string; companyName: string; roleId: string; roleKey: string; roleName: string; isActive: boolean; assignedAt: string; }
export interface UserDto { id: string; email: string; fullName: string; phoneNumber?: string | null; isActive: boolean; isSuperAdmin: boolean; createdAt: string; lastLoginAt?: string | null; assignments: AssignmentDto[]; }
export interface RoleDto { id: string; key: string; name: string; description?: string | null; isSystem: boolean; companyId?: string | null; permissions: string[]; }

// ── Companies ──
export interface CompanyDto {
  id: string; name: string; code: string; description?: string | null; logoUrl?: string | null;
  primaryColor: string; secondaryColor: string; contactName?: string | null; contactEmail?: string | null; contactPhone?: string | null;
  status: CompanyStatus; createdAt: string; formsCount: number; usersCount: number; sessionsCount: number; settings: Record<string, string | null>;
}
export interface PlatformStats {
  totalCompanies: number; activeCompanies: number; suspendedCompanies: number; totalAdmins: number; totalUsers: number;
  totalForms: number; totalQuizzes: number; totalSurveys: number; totalParticipants: number; totalSessions: number; totalResponses: number;
}
export interface CompanyComparison {
  companyId: string; companyName: string; status: string; forms: number; sessions: number; completed: number;
  completionRate: number; avgQuizScore?: number | null; avgSurveyRating?: number | null; negativeRate: number; participants: number;
  negativeCount?: number; sentimentTotal?: number;
}

// ── Taxonomy ──
export interface DepartmentDto { id: string; name: string; code?: string | null; description?: string | null; isActive: boolean; participantCount: number; }
export interface DepartmentUpsertRequest { name: string; code?: string | null; description?: string | null; isActive: boolean; }
export interface CategoryDto {
  id: string; parentId?: string | null; name: string; description?: string | null; color: string; icon?: string | null;
  weight: number; sortOrder: number; isActive: boolean; customFieldsJson?: string | null; questionCount: number; childrenCount: number;
}
export interface TagDto { id: string; name: string; color: string; }

// ── Questions ──
export interface OptionDto { id?: string | null; text: string; description?: string | null; imageUrl?: string | null; order: number; score: number; isCorrect: boolean; isExclusive: boolean; sentiment?: Sentiment | null; }
export interface MatrixRowDto { id?: string | null; label: string; description?: string | null; order: number; correctOptionId?: string | null; }
export interface QuestionCategoryDto { categoryId: string; name: string; color?: string | null; isPrimary: boolean; weight: number; }
export interface QuestionTagDto { id: string; name: string; color: string; }
export interface QuestionDto {
  id: string; currentVersionId?: string | null; isArchived: boolean; questionVersionId: string;
  title: string; description?: string | null; instructions?: string | null; imageUrl?: string | null; attachmentUrl?: string | null;
  type: QuestionType; difficulty: Difficulty; expectedSeconds?: number | null; isRequired: boolean;
  primaryCategoryId?: string | null; primaryCategoryName?: string | null; categories: QuestionCategoryDto[]; tags: QuestionTagDto[];
  isAiGenerated: boolean; isApproved: boolean; versionNumber: number; options: OptionDto[]; matrixRows: MatrixRowDto[];
  numericAnswer?: number | null; numericTolerance?: number | null; acceptedAnswers: string[];
  scaleMin?: number | null; scaleMax?: number | null; scaleMinLabel?: string | null; scaleMaxLabel?: string | null;
  randomizeOptions: boolean; validationJson?: string | null; createdAt: string; updatedAt?: string | null; usageCount: number; sourceDocumentId?: string | null;
}
export interface OptionRequest { id?: string | null; text: string; description?: string | null; imageUrl?: string | null; score: number; isCorrect: boolean; isExclusive: boolean; sentiment?: Sentiment | null; }
export interface MatrixRowRequest { id?: string | null; label: string; description?: string | null; correctOptionId?: string | null; }
export interface QuestionUpsertRequest {
  title: string; description?: string | null; instructions?: string | null; imageUrl?: string | null; attachmentUrl?: string | null;
  type: QuestionType; difficulty: Difficulty; expectedSeconds?: number | null; isRequired: boolean;
  primaryCategoryId?: string | null; secondaryCategoryIds?: string[] | null; tags?: string[] | null;
  options?: OptionRequest[] | null; matrixRows?: MatrixRowRequest[] | null;
  numericAnswer?: number | null; numericTolerance?: number | null; acceptedAnswers?: string[] | null;
  scaleMin?: number | null; scaleMax?: number | null; scaleMinLabel?: string | null; scaleMaxLabel?: string | null;
  randomizeOptions?: boolean; validationJson?: string | null;
}
export interface QuestionListResult { items: QuestionDto[]; total: number; page: number; pageSize: number; }

// ── Forms / Builder ──
export interface FormListItemDto {
  id: string; title: string; description?: string | null; type: FormType; status: FormStatus; publicToken: string;
  tokenEnabled: boolean; tokenExpiresAt?: string | null; maxResponses?: number | null; allowMultipleAttempts: boolean;
  responseCount: number; startedCount: number; inProgressCount: number; startAt?: string | null; endAt?: string | null;
  publishedAt?: string | null; currentVersionNumber?: number | null; draftVersionNumber: number; createdAt: string; updatedAt?: string | null;
  hasUnpublishedChanges: boolean;
}
export interface FormListResult { items: FormListItemDto[]; total: number; page: number; pageSize: number; }
export interface FormQuestionCondition { id?: string | null; dependsOnFormQuestionId: string; operator: ConditionOperator; value?: string | null; hideWhenMatched: boolean; }
export interface FormQuestionDto {
  id?: string | null; sectionId?: string | null; questionVersionId?: string | null; bankQuestionId?: string | null; order: number;
  isRequired: boolean; scoreOverride?: number | null; partialScoring?: boolean | null; negativePerWrong?: number | null;
  timeLimitSeconds?: number | null; shuffleOptions: boolean; titleOverride?: string | null; title: string; description?: string | null;
  instructions?: string | null; imageUrl?: string | null; attachmentUrl?: string | null; type: QuestionType; difficulty: Difficulty;
  expectedSeconds?: number | null; primaryCategoryId?: string | null; secondaryCategoryIds?: string[] | null; tags?: string[] | null;
  options: OptionDto[]; matrixRows: MatrixRowDto[]; numericAnswer?: number | null; numericTolerance?: number | null;
  acceptedAnswers?: string[] | null; scaleMin?: number | null; scaleMax?: number | null; scaleMinLabel?: string | null; scaleMaxLabel?: string | null;
  randomizeOptions: boolean; validationJson?: string | null; conditions: FormQuestionCondition[];
}
export interface FormSectionDto { id?: string | null; title: string; description?: string | null; instructions?: string | null; order: number; }
export interface FormParticipantFieldDto { id?: string | null; fieldKey: string; label: string; mode: FieldMode; isCustom: boolean; order: number; }
export interface PerformanceLevelDto { name: string; minPercentage: number; maxPercentage: number; color: string; order: number; }
export interface FormBuilderDto {
  id: string; title: string; description?: string | null; type: FormType; status: FormStatus; publicToken: string;
  tokenEnabled: boolean; tokenExpiresAt?: string | null; maxResponses?: number | null; allowMultipleAttempts: boolean;
  currentVersionId?: string | null; workingVersionId?: string | null; workingVersionNumber: number; publishedAt?: string | null; createdAt: string;
  coverImageUrl?: string | null; logoUrl?: string | null; theme: string; primaryColor: string; secondaryColor: string;
  backgroundStyle: string; fontFamily: string; welcomeTitle?: string | null; welcomeMessage?: string | null;
  completionTitle?: string | null; completionMessage?: string | null; thankYouMessage?: string | null;
  startAt?: string | null; endAt?: string | null; totalTimeLimitMinutes?: number | null; perQuestionTimeLimitSeconds?: number | null;
  showCountdown: boolean; allowBackwardNavigation: boolean; allowReview: boolean; allowUnanswered: boolean;
  autoSubmitOnTimeout: boolean; allowResume: boolean; maxAttempts?: number | null; allowAnswerEditing: boolean;
  randomizeQuestions: boolean; randomizeOptions: boolean; oneQuestionPerPage: boolean; showProgress: boolean; showQuestionNumbers: boolean;
  showResultsImmediately: boolean; showCorrectAnswers: boolean; showExplanations: boolean; allowAnonymous: boolean; allowEditAfterSubmit: boolean;
  passingPercentage?: number | null; allowPartialScoring: boolean; negativePerWrong: number;
  sections: FormSectionDto[]; questions: FormQuestionDto[]; participantFields: FormParticipantFieldDto[]; performanceLevels: PerformanceLevelDto[];
}
export type FormBuilderSaveRequest = Omit<FormBuilderDto, 'id' | 'status' | 'publicToken' | 'tokenEnabled' | 'tokenExpiresAt' | 'maxResponses' | 'allowMultipleAttempts' | 'currentVersionId' | 'workingVersionId' | 'workingVersionNumber' | 'publishedAt' | 'createdAt' | 'type'> & { type: FormType };
export interface PublishResult { success: boolean; errors: string[]; publicToken?: string | null; }
export interface FormLinkUpdateRequest { tokenEnabled?: boolean | null; tokenExpiresAt?: string | null; maxResponses?: number | null; allowMultipleAttempts?: boolean | null; }
export interface FormShareDto {
  formId: string; formTitle: string; formType: FormType; publicToken: string; statsToken: string;
  viewerUsername?: string | null; viewerPassword?: string | null; viewerCreatedAt?: string | null;
}
export interface PublicStatsOverview {
  totalSessions: number; completedSessions: number; activeSessions: number; completionRate: number;
  abandonmentRate: number; avgCompletionSeconds: number; avgQuizScore?: number | null;
  participationByDay: { date: string; started: number; completed: number }[];
}
export interface MatrixRowStats {
  label: string; distribution: { label: string; count: number; percent: number }[];
  mostSelected?: string | null; leastSelected?: string | null;
}
export interface PublicQuestionStats {
  formQuestionId: string; title: string; type: QuestionType; views: number; totalAnswers: number;
  avgResponseSeconds?: number | null; distribution: { label: string; count: number; percent: number }[];
  mostSelected?: string | null; leastSelected?: string | null; rows?: MatrixRowStats[] | null;
}
export interface PublicFormStats {
  title: string; description?: string | null; type: FormType; status: string; publishedAt?: string | null;
  overview: PublicStatsOverview; questions: PublicQuestionStats[];
}
export interface FormQuestionBrief { id: string; title: string; type: QuestionType; order: number; }

// ── Public participation ──
export interface PublicOption { id: string; text: string; description?: string | null; imageUrl?: string | null; }
export interface PublicMatrixRow { id: string; label: string; description?: string | null; }
export interface PublicQuestion {
  id: string; order: number; sectionId?: string | null; type: QuestionType; title: string; description?: string | null;
  instructions?: string | null; imageUrl?: string | null; attachmentUrl?: string | null; isRequired: boolean;
  options: PublicOption[]; matrixRows: PublicMatrixRow[]; scaleMin?: number | null; scaleMax?: number | null;
  scaleMinLabel?: string | null; scaleMaxLabel?: string | null; timeLimitSeconds?: number | null; validationJson?: string | null;
  conditions: FormQuestionCondition[]; expectedSeconds?: number | null;
}
export interface PublicParticipantField { fieldKey: string; label: string; mode: FieldMode; isCustom: boolean; order: number; }
export interface PublicForm {
  token: string; title: string; description?: string | null; type: FormType; coverImageUrl?: string | null; logoUrl?: string | null;
  theme: string; primaryColor: string; secondaryColor: string; backgroundStyle: string; fontFamily: string;
  welcomeTitle?: string | null; welcomeMessage?: string | null; completionTitle?: string | null; completionMessage?: string | null;
  thankYouMessage?: string | null; startAt?: string | null; endAt?: string | null; totalTimeLimitMinutes?: number | null;
  perQuestionTimeLimitSeconds?: number | null; showCountdown: boolean; allowAnonymous: boolean; allowMultipleAttempts: boolean; allowReview: boolean;
  allowBackwardNavigation: boolean; oneQuestionPerPage: boolean; showProgress: boolean; showQuestionNumbers: boolean;
  allowResume: boolean; maxAttempts?: number | null; participantFields: PublicParticipantField[]; departments: { id: string; name: string }[];
  sections: FormSectionDto[]; questions: PublicQuestion[]; availability: string; availabilityMessage?: string | null;
}
export interface StartSessionRequest {
  anonymous: boolean; fullName?: string | null; phone?: string | null; departmentId?: string | null;
  employeeId?: string | null; email?: string | null; customFields?: Record<string, string> | null;
  browser?: string | null; deviceType?: string | null; technicalInfo?: string | null; clientId?: string | null;
}
export interface PublicAnswerState {
  formQuestionId: string; isAnswered: boolean; text?: string | null; numericValue?: number | null; boolValue?: boolean | null;
  dateValue?: string | null; selectedOptionIds: string[]; jsonValue?: string | null;
}
export interface PublicResult {
  totalScore: number; maxScore: number; percentage: number; isPassed?: boolean | null; performanceLevel?: string | null;
  correctCount: number; incorrectCount: number; unansweredCount: number; categoryPercentages?: Record<string, number> | null;
  questionResults?: { formQuestionId: string; isAnswered: boolean; isCorrect?: boolean | null; score?: number | null; maxScore?: number | null; correctAnswerDisplay?: string | null; explanation?: string | null }[] | null;
}
export interface PublicSessionState {
  sessionToken: string; status: SessionStatus; startedAt: string; submittedAt?: string | null; expiresAt?: string | null;
  remainingSeconds?: number | null; currentQuestionIndex: number; totalQuestions: number; answeredQuestions: number;
  canSubmit: boolean; answers: PublicAnswerState[]; result?: PublicResult | null;
}
export interface StartSessionResponse { sessionToken: string; resumed: boolean; availability: string; state: PublicSessionState; }
export interface SaveAnswerRequest { text?: string | null; numericValue?: number | null; boolValue?: boolean | null; dateValue?: string | null; selectedOptionIds?: string[] | null; jsonValue?: string | null; }
export interface SaveAnswerResponse { saved: boolean; remainingSeconds?: number | null; expiresAt?: string | null; }
export interface HeartbeatResponse { status: SessionStatus; remainingSeconds?: number | null; expired: boolean; }

// ── Admin sessions / live ──
export interface SessionListItem {
  id: string; formId: string; formTitle: string; formType: FormType; participantName?: string | null; anonymousId?: string | null;
  isAnonymous: boolean; departmentName?: string | null; status: SessionStatus; startedAt: string; submittedAt?: string | null;
  durationSeconds?: number | null; completionPercent: number; score?: number | null; maxScore?: number | null; percentage?: number | null;
  isPassed?: boolean | null; answeredQuestions: number; totalQuestions: number; attemptNumber: number;
}
export interface PagedResult<T> { items: T[]; total: number; page: number; pageSize: number; }
export interface SessionEventDto { id: number; type: string; formQuestionId?: string | null; questionTitle?: string | null; dataJson?: string | null; occurredAt: string; }
export interface AnswerVersionDto { versionNumber: number; eventType: string; displayValue?: string | null; answerText?: string | null; numericValue?: number | null; boolValue?: boolean | null; selectedOptionIdsJson?: string | null; createdAt: string; }
export interface SessionAnswerDetail {
  formQuestionId: string; order: number; questionTitle: string; questionType: QuestionType; isAnswered: boolean; displayValue?: string | null;
  score?: number | null; maxScore?: number | null; isCorrect?: boolean | null; firstAnsweredAt?: string | null; lastAnsweredAt?: string | null;
  answerDurationSeconds?: number | null; versions: AnswerVersionDto[]; categories: string[];
}
export interface SessionDetail {
  id: string; formId: string; formTitle: string; formType: FormType; formVersionNumber: number;
  participant?: { id?: string | null; fullName?: string | null; phone?: string | null; email?: string | null; employeeId?: string | null; departmentId?: string | null; departmentName?: string | null; customFields: Record<string, string> } | null;
  anonymousId?: string | null; isAnonymous: boolean; departmentName?: string | null; status: SessionStatus;
  startedAt: string; submittedAt?: string | null; expiresAt?: string | null; lastActivityAt: string; durationSeconds?: number | null;
  completionPercent: number; totalQuestions: number; answeredQuestions: number; attemptNumber: number;
  score?: number | null; maxScore?: number | null; percentage?: number | null; isPassed?: boolean | null;
  ipAddress?: string | null; browser?: string | null; deviceType?: string | null; technicalInfo?: string | null;
  answers: SessionAnswerDetail[]; events: SessionEventDto[];
  result?: { totalScore: number; maxScore: number; percentage: number; isPassed?: boolean | null; performanceLevel?: string | null; correctCount: number; incorrectCount: number; unansweredCount: number; requiresManualReview: boolean; categoryScores: Record<string, number>; difficultyScores: Record<string, number> } | null;
}
export interface LiveStats {
  activeSessions: number; startedToday: number; completedToday: number; abandonedToday: number; avgDurationSeconds: number;
  completionRate: number; answersLastHour: number; recent: LiveActivity[];
}
export interface LiveActivity { sessionId: string; formTitle: string; participantLabel: string; isAnonymous: boolean; departmentName?: string | null; eventType: string; questionTitle?: string | null; at: string; }

// ── Analytics ──
export interface AnalyticsQuery { formId?: string; formType?: string; from?: string; to?: string; departmentId?: string; categoryId?: string; anonymous?: string; status?: string; }
export interface OverviewDto {
  totalForms: number; publishedForms: number; totalParticipants: number; totalSessions: number; completedSessions: number;
  activeSessions: number; completionRate: number; abandonmentRate: number; avgCompletionSeconds: number; avgQuizScore?: number | null;
  participationByDay: { date: string; started: number; completed: number }[];
  byType: { type: string; forms: number; sessions: number; completed: number }[];
  finishedSessions?: number; abandonedSessions?: number; expiredSessions?: number;
}
export interface IssueStat { categoryName: string; responses: number; avgRating?: number | null; negativeRate: number; weightedImpact: number; negativeCount?: number; }
export interface DepartmentAnalytics {
  departmentId?: string | null; departmentName: string; participants: number; sessions: number; completed: number;
  avgQuizScore?: number | null; avgSurveyRating?: number | null; negativeRate: number; positiveRate: number; flaggedAnswers: number; topIssues: IssueStat[];
  positiveCount?: number; neutralCount?: number; negativeCount?: number;
}
export interface TrendPoint { period: string; responses: number; avgRating?: number | null; negativeRate: number; negativeCount: number; weightedNegative: number; }
export interface CategoryAnalytics {
  categoryId: string; name: string; parentId?: string | null; color: string; responses: number; avgRating?: number | null;
  negativeRate: number; positiveRate: number; mostCommonAnswer?: string | null; weightedNegative: number; trend: TrendPoint[];
  byDepartment: { departmentName: string; responses: number; avgRating?: number | null; negativeRate: number; positiveCount?: number; neutralCount?: number; negativeCount?: number }[];
  positiveCount?: number; neutralCount?: number; negativeCount?: number;
}
export interface QuestionAnalytics {
  formQuestionId: string; title: string; type: QuestionType; views: number; totalAnswers: number; answerChanges: number;
  avgResponseSeconds?: number | null; abandonedAfterView: number;
  distribution: { label: string; count: number; percent: number }[];
  mostSelected?: string | null; leastSelected?: string | null;
  byDepartment: { departmentName: string; answers: number; avgNumeric?: number | null; optionCounts: Record<string, number> }[];
  formTitle: string; rows?: MatrixRowStats[] | null;
}
export interface EmergingIssue { categoryName: string; recentNegative: number; previousNegative: number; growthPercent: number; weightedImpact: number; }

// ── AI Import ──
export interface ImportJobListItem {
  id: string; title: string; status: ImportJobStatus; statusMessage?: string | null; error?: string | null;
  documentsCount: number; draftsCount: number; approvedDrafts: number; pendingDrafts: number; createdAt: string; completedAt?: string | null;
}
export interface ImportedDocument {
  id: string; originalName: string; mimeType: string; sizeBytes: number; status: string; error?: string | null; pageCount?: number | null;
  extractedContents: { id: string; location: string; rawText: string; structureJson?: string | null }[];
}
export interface ImportDraftOption { id: string; text: string; isCorrect: boolean; score: number; order: number; isAiSuggested: boolean; }
export interface ImportDraft {
  id: string; documentId?: string | null; sourceLocation: string; originalText: string; rawQuestionText?: string | null;
  cleanedText: string; description?: string | null; suggestedType: string; finalType?: string | null; suggestedDifficulty: string;
  finalDifficulty?: string | null; primaryCategoryId?: string | null; suggestedCategoryName?: string | null; suggestedCategoryId?: string | null;
  suggestedSubCategoryName?: string | null; suggestedSubCategoryId?: string | null; suggestedTags: string[]; tags: string[];
  secondaryCategoryIds: string[]; confidence: number; needsReview: boolean; reviewReason?: string | null; status: string;
  categoryConfirmed: boolean; optionsConfirmed: boolean; isDuplicateCandidate: boolean; mergedIntoDraftId?: string | null;
  adminEdited: boolean; order: number; options: ImportDraftOption[]; createdQuestionId?: string | null;
  numericAnswer?: number | null; numericTolerance?: number | null;
}
export interface ImportApproval { id: string; stage: string; decision: string; notes?: string | null; userId?: string | null; createdAt: string; }
export interface ImportJobDetail {
  id: string; title: string; status: ImportJobStatus; statusMessage?: string | null; error?: string | null; targetFormId?: string | null;
  createdAt: string; completedAt?: string | null; documents: ImportedDocument[]; drafts: ImportDraft[]; approvals: ImportApproval[];
  allowedNextActions: string[];
}
export interface ImportDraftOptionRequest { id?: string | null; text: string; isCorrect: boolean; score: number; order: number; }
export interface ImportDraftUpdateRequest {
  cleanedText?: string | null; description?: string | null; type?: string | null; difficulty?: string | null;
  primaryCategoryId?: string | null; secondaryCategoryIds?: string[] | null; tags?: string[] | null;
  options?: ImportDraftOptionRequest[] | null; isDuplicateCandidate?: boolean | null; numericAnswer?: number | null; numericTolerance?: number | null;
}
export interface FinalizeImportRequest { saveToBank: boolean; formId?: string | null; formTitle?: string | null; formType?: string | null; addAllApproved?: boolean; }
export interface FinalizeImportResult { createdQuestions: number; formId?: string | null; message: string; }

// ── Settings / AI ──
export interface AiSettings { provider: string; baseUrl?: string | null; model?: string | null; hasApiKey: boolean; temperature: number; maxTokens: number; timeoutSeconds: number; maxRetries: number; isEnabled: boolean; }
export interface AuditLogItem { id: number; userId?: string | null; userName?: string | null; action: string; entityType?: string | null; entityId?: string | null; detailsJson?: string | null; ipAddress?: string | null; createdAt: string; }

// ── Formatting helpers ──
export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
}
export function fmtTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
export function fmtDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined) return '—';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} ث`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return r ? `${m} د ${r} ث` : `${m} د`;
  const h = Math.floor(m / 60);
  return `${h} س ${m % 60} د`;
}
export function fmtNumber(n?: number | null, digits = 0): string {
  if (n === null || n === undefined || isNaN(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

// ── Labels / helpers ──
export const QUESTION_TYPES: { type: QuestionType; label: string; icon: string; hasOptions: boolean; isChoice: boolean; isScale: boolean; isText: boolean; isMatrix: boolean; isNumeric: boolean }[] = [
  { type: 'SingleChoice', label: 'اختيار واحد', icon: 'CircleDot', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'MultipleChoice', label: 'اختيار متعدد', icon: 'ListChecks', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'TrueFalse', label: 'صح / خطأ', icon: 'ToggleLeft', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'YesNo', label: 'نعم / لا', icon: 'ThumbsUp', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'Dropdown', label: 'قائمة منسدلة', icon: 'ChevronDownSquare', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'ShortText', label: 'نص قصير', icon: 'Type', hasOptions: false, isChoice: false, isScale: false, isText: true, isMatrix: false, isNumeric: false },
  { type: 'LongText', label: 'نص طويل', icon: 'AlignRight', hasOptions: false, isChoice: false, isScale: false, isText: true, isMatrix: false, isNumeric: false },
  { type: 'Numeric', label: 'إجابة رقمية', icon: 'Hash', hasOptions: false, isChoice: false, isScale: false, isText: false, isMatrix: false, isNumeric: true },
  { type: 'RatingScale', label: 'مقياس تقييم (نجوم)', icon: 'Star', hasOptions: false, isChoice: false, isScale: true, isText: false, isMatrix: false, isNumeric: false },
  { type: 'LinearScale', label: 'مقياس خطي', icon: 'SlidersHorizontal', hasOptions: false, isChoice: false, isScale: true, isText: false, isMatrix: false, isNumeric: false },
  { type: 'Date', label: 'تاريخ', icon: 'Calendar', hasOptions: false, isChoice: false, isScale: false, isText: true, isMatrix: false, isNumeric: false },
  { type: 'Time', label: 'وقت', icon: 'Clock', hasOptions: false, isChoice: false, isScale: false, isText: true, isMatrix: false, isNumeric: false },
  { type: 'FileUpload', label: 'رفع ملف', icon: 'Upload', hasOptions: false, isChoice: false, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'Ranking', label: 'ترتيب خيارات', icon: 'ArrowUpDown', hasOptions: true, isChoice: false, isScale: false, isText: false, isMatrix: false, isNumeric: false },
  { type: 'Matrix', label: 'بنود باختيارات (مصفوفة)', icon: 'Table2', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: true, isNumeric: false },
  { type: 'MultiStatement', label: 'عبارات متعددة بتقييم', icon: 'List', hasOptions: true, isChoice: true, isScale: false, isText: false, isMatrix: true, isNumeric: false },
];

export function questionTypeMeta(t: string) {
  return QUESTION_TYPES.find(x => x.type === t) || QUESTION_TYPES[0];
}

export const QUESTION_TYPE_LABEL: Record<string, string> = Object.fromEntries(QUESTION_TYPES.map(q => [q.type, q.label]));

export const FORM_TYPE_LABEL: Record<string, string> = { Quiz: 'اختبار', Survey: 'استبيان' };
export const FORM_STATUS_LABEL: Record<string, string> = {
  Draft: 'مسودة', Scheduled: 'مجدول', Published: 'منشور', Paused: 'متوقف مؤقتًا', Closed: 'مغلق', Archived: 'مؤرشف',
};
export const FORM_STATUS_COLOR: Record<string, string> = {
  Draft: '', Scheduled: 'blue', Published: 'green', Paused: 'amber', Closed: 'red', Archived: 'purple',
};
export const SESSION_STATUS_LABEL: Record<string, string> = {
  InProgress: 'قيد التنفيذ', Submitted: 'مكتمل', Expired: 'منتهي الوقت', Abandoned: 'متروك',
};
export const SESSION_STATUS_COLOR: Record<string, string> = {
  InProgress: 'blue', Submitted: 'green', Expired: 'amber', Abandoned: 'red',
};
export const COMPANY_STATUS_LABEL: Record<string, string> = { Active: 'نشطة', Suspended: 'موقوفة', Archived: 'مؤرشفة' };
export const IMPORT_STATUS_LABEL: Record<string, string> = {
  Uploaded: 'تم الرفع', Processing: 'قيد المعالجة', Extracting: 'استخراج النص', Cleaning: 'تنظيف المحتوى', Categorizing: 'التصنيف الذكي',
  AwaitingQuestionApproval: 'بانتظار اعتماد الأسئلة', AwaitingCategoryApproval: 'بانتظار اعتماد التصنيفات',
  AwaitingAnswerConfiguration: 'بانتظار ضبط الخيارات', AwaitingFinalReview: 'بانتظار المراجعة النهائية', Completed: 'مكتمل', Failed: 'فشل',
};
export const IMPORT_STAGE_LABEL: Record<string, string> = {
  QuestionApproval: 'اعتماد الأسئلة', CategoryApproval: 'اعتماد التصنيفات', AnswerConfiguration: 'ضبط الخيارات', FinalReview: 'المراجعة النهائية',
  Approved: 'اعتماد', Rejected: 'رفض',
};
export const EVENT_TYPE_LABEL: Record<string, string> = {
  SessionCreated: 'إنشاء الجلسة', FormOpened: 'فتح النموذج', IntroductionViewed: 'مشاهدة المقدمة', ParticipantInfoEntered: 'إدخال بيانات المشارك',
  FormStarted: 'بدء النموذج', QuestionDisplayed: 'عرض السؤال', QuestionAnswered: 'الإجابة عن السؤال', AnswerModified: 'تعديل الإجابة',
  AnswerCleared: 'مسح الإجابة', NavigatedNext: 'الانتقال للتالي', NavigatedPrevious: 'الانتقال للسابق', SectionOpened: 'فتح القسم',
  FileUploaded: 'رفع ملف', FormPaused: 'إيقاف مؤقت', FormResumed: 'استئناف', FormSubmitted: 'إرسال النموذج', TimerExpired: 'انتهاء الوقت',
  SessionAbandoned: 'ترك الجلسة', ValidationError: 'خطأ تحقق', ConnectionInterrupted: 'انقطاع الاتصال', SessionCompleted: 'اكتمال الجلسة',
};
export const DIFFICULTY_LABEL: Record<string, string> = { Easy: 'سهل', Medium: 'متوسط', Hard: 'صعب' };
export const OPERATOR_LABEL: Record<string, string> = {
  Equals: 'يساوي', NotEquals: 'لا يساوي', Contains: 'يحتوي على', GreaterThan: 'أكبر من', LessThan: 'أصغر من', IsAnswered: 'تمت الإجابة', IsNotAnswered: 'لم تتم الإجابة',
};
export const FIELD_KEY_LABEL: Record<string, string> = {
  FullName: 'الاسم الكامل', Phone: 'رقم الهاتف', Department: 'الإدارة / القسم', EmployeeId: 'الرقم الوظيفي', Email: 'البريد الإلكتروني',
};
export const PERMISSIONS_LIST: { key: string; label: string }[] = [
  { key: 'forms.view', label: 'عرض النماذج' }, { key: 'forms.edit', label: 'إنشاء وتعديل النماذج' }, { key: 'forms.publish', label: 'نشر النماذج' },
  { key: 'questions.manage', label: 'إدارة بنك الأسئلة' }, { key: 'categories.manage', label: 'إدارة التصنيفات' }, { key: 'departments.manage', label: 'إدارة الإدارات' },
  { key: 'participants.view', label: 'عرض المشاركين' }, { key: 'responses.view', label: 'عرض الردود' }, { key: 'sessions.live', label: 'متابعة الجلسات المباشرة' },
  { key: 'analytics.view', label: 'عرض التحليلات' }, { key: 'reports.export', label: 'تصدير التقارير' }, { key: 'audit.view', label: 'عرض سجل التدقيق' },
  { key: 'aiimport.run', label: 'استيراد المستندات بالذكاء الاصطناعي' }, { key: 'settings.manage', label: 'إدارة الإعدادات' },
];
