// Organized API service functions — all HTTP traffic goes through api().
import { api, downloadBlob } from './api';
import type {
  AnalyticsQuery, AuthResponse, CategoryAnalytics, CategoryDto, CompanyComparison, CompanyDto, DepartmentAnalytics, DepartmentDto,
  EmergingIssue, FinalizeImportRequest, FinalizeImportResult, FormBuilderDto, FormBuilderSaveRequest, FormLinkUpdateRequest, FormListItemDto,
  FormListResult, ImportJobDetail, ImportJobListItem, ImportDraft, ImportDraftUpdateRequest, LiveStats, OverviewDto, PagedResult,
  PlatformStats, PublishResult, QuestionAnalytics, QuestionDto, QuestionListResult, QuestionUpsertRequest, RoleDto, SessionDetail, SessionListItem,
  TagDto, UserDto, UserInfo, AiSettings, DepartmentUpsertRequest, AuditLogItem, FormShareDto, FormQuestionBrief, PublicFormStats,
} from '../types';

const qs = (params: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ── Auth ──
export const authApi = {
  login: (email: string, password: string, companyId?: string | null) =>
    api<AuthResponse>('/api/auth/login', { method: 'POST', body: { email, password, companyId: companyId || null }, raw: true }),
  refresh: (refreshToken: string) => api<AuthResponse>('/api/auth/refresh', { method: 'POST', body: { refreshToken }, raw: true }),
  logout: (refreshToken: string) => api('/api/auth/logout', { method: 'POST', body: { refreshToken }, raw: true }).catch(() => null),
  me: () => api<UserInfo>('/api/auth/me'),
};

// ── Companies (Super Admin) ──
export const companiesApi = {
  list: () => api<CompanyDto[]>('/api/companies'),
  stats: () => api<PlatformStats>('/api/companies/platform-stats'),
  compare: () => api<CompanyComparison[]>('/api/companies/compare'),
  get: (id: string) => api<CompanyDto>(`/api/companies/${id}`),
  create: (body: any) => api<CompanyDto>('/api/companies', { method: 'POST', body }),
  update: (id: string, body: any) => api<CompanyDto>(`/api/companies/${id}`, { method: 'PUT', body }),
  uploadLogo: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api<CompanyDto>(`/api/companies/${id}/logo`, { method: 'POST', formData: fd });
  },
  setStatus: (id: string, status: string) => api<CompanyDto>(`/api/companies/${id}/status`, { method: 'POST', body: { status } }),
  archive: (id: string) => api<CompanyDto>(`/api/companies/${id}`, { method: 'DELETE' }),
  settings: (id: string) => api<Record<string, string | null>>(`/api/companies/${id}/settings`),
  updateSettings: (id: string, values: Record<string, string | null>) => api<Record<string, string | null>>(`/api/companies/${id}/settings`, { method: 'PUT', body: values }),
  roles: (companyId: string) => api<RoleDto[]>(`/api/companies/${companyId}/roles`),
  createRole: (companyId: string, body: any) => api<RoleDto>(`/api/companies/${companyId}/roles`, { method: 'POST', body }),
  updateRole: (companyId: string, roleId: string, body: any) => api<RoleDto>(`/api/companies/${companyId}/roles/${roleId}`, { method: 'PUT', body }),
  deleteRole: (companyId: string, roleId: string) => api(`/api/companies/${companyId}/roles/${roleId}`, { method: 'DELETE' }),
};

// ── Users (Super Admin) ──
export const usersApi = {
  list: (search?: string) => api<UserDto[]>(`/api/users${qs({ search })}`),
  create: (body: any) => api<UserDto>('/api/users', { method: 'POST', body }),
  update: (id: string, body: any) => api<UserDto>(`/api/users/${id}`, { method: 'PUT', body }),
  removeAssignment: (userId: string, companyId: string) => api(`/api/users/${userId}/assignments/${companyId}`, { method: 'DELETE' }),
};

// ── Taxonomy ──
export const taxonomyApi = {
  departments: () => api<DepartmentDto[]>('/api/departments'),
  createDepartment: (body: DepartmentUpsertRequest) => api<DepartmentDto>('/api/departments', { method: 'POST', body }),
  updateDepartment: (id: string, body: DepartmentUpsertRequest) => api<DepartmentDto>(`/api/departments/${id}`, { method: 'PUT', body }),
  deleteDepartment: (id: string) => api(`/api/departments/${id}`, { method: 'DELETE' }),
  categories: () => api<CategoryDto[]>('/api/categories'),
  createCategory: (body: any) => api<CategoryDto>('/api/categories', { method: 'POST', body }),
  updateCategory: (id: string, body: any) => api<CategoryDto>(`/api/categories/${id}`, { method: 'PUT', body }),
  deleteCategory: (id: string) => api(`/api/categories/${id}`, { method: 'DELETE' }),
  tags: () => api<TagDto[]>('/api/categories/tags'),
};

// ── Question bank ──
export const questionsApi = {
  list: (params: { search?: string; categoryId?: string; type?: string; difficulty?: string; tag?: string; sourceDocumentId?: string; archived?: boolean; includeArchived?: boolean; page?: number; pageSize?: number }) =>
    api<QuestionListResult>(`/api/questions${qs(params)}`),
  get: (id: string) => api<QuestionDto>(`/api/questions/${id}`),
  create: (body: QuestionUpsertRequest, formType: 'Quiz' | 'Survey') => api<QuestionDto>(`/api/questions${qs({ formType })}`, { method: 'POST', body }),
  update: (id: string, body: QuestionUpsertRequest, formType?: string) => api<QuestionDto>(`/api/questions/${id}${qs({ formType })}`, { method: 'PUT', body }),
  archive: (id: string) => api<QuestionDto>(`/api/questions/${id}/archive`, { method: 'POST' }),
  restore: (id: string) => api<QuestionDto>(`/api/questions/${id}/restore`, { method: 'POST' }),
  duplicate: (id: string) => api<QuestionDto>(`/api/questions/${id}/duplicate`, { method: 'POST' }),
  remove: (id: string) => api(`/api/questions/${id}`, { method: 'DELETE' }),
  bulkClassify: (body: any) => api<QuestionDto[]>('/api/questions/bulk-classify', { method: 'POST', body }),
};

// ── Forms ──
export const formsApi = {
  list: (params: { search?: string; type?: string; status?: string; page?: number; pageSize?: number }) =>
    api<FormListResult>(`/api/forms${qs(params)}`),
  create: (title: string, type: 'Quiz' | 'Survey', description?: string) =>
    api<FormBuilderDto>('/api/forms', { method: 'POST', body: { title, type, description } }),
  builder: (id: string) => api<FormBuilderDto>(`/api/forms/${id}/builder`),
  saveBuilder: (id: string, body: FormBuilderSaveRequest) => api<FormBuilderDto>(`/api/forms/${id}/builder`, { method: 'PUT', body }),
  publish: (id: string) => api<PublishResult>(`/api/forms/${id}/publish`, { method: 'POST' }),
  setStatus: (id: string, status: string) => api<FormBuilderDto>(`/api/forms/${id}/status`, { method: 'POST', body: { status } }),
  updateLink: (id: string, body: FormLinkUpdateRequest) => api<FormBuilderDto>(`/api/forms/${id}/link`, { method: 'PUT', body }),
  regenerateToken: (id: string) => api<FormBuilderDto>(`/api/forms/${id}/regenerate-token`, { method: 'POST' }),
  duplicate: (id: string) => api<FormBuilderDto>(`/api/forms/${id}/duplicate`, { method: 'POST' }),
  remove: (id: string) => api(`/api/forms/${id}`, { method: 'DELETE' }),
  qrUrl: (id: string, baseUrl: string) => api<Blob>(`/api/forms/${id}/qr${qs({ baseUrl })}`, { responseType: 'blob' }),
  share: (id: string) => api<FormShareDto>(`/api/forms/${id}/share`),
  resetSharePassword: (id: string) => api<FormShareDto>(`/api/forms/${id}/share/reset-password`, { method: 'POST' }),
};

const excelFileName = (title?: string) => {
  const clean = (title || 'استجابات-النموذج').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 100);
  return `${clean || 'responses'}.xlsx`;
};

// ── Form stats (requires login: per-form viewer account or company admin) ──
export const formStatsApi = {
  get: (token: string) => api<PublicFormStats>(`/api/form-stats/${encodeURIComponent(token)}`),
  async exportExcel(token: string, title?: string) {
    const blob = await api<Blob>(`/api/form-stats/${encodeURIComponent(token)}/export`, { responseType: 'blob' });
    downloadBlob(blob, excelFileName(title));
  },
};

// ── Sessions / Live / Analytics / Reports / Audit ──
export const sessionsApi = {
  list: (params: { formId?: string; status?: string; departmentId?: string; anonymous?: string; from?: string; to?: string; search?: string; page?: number; pageSize?: number }) =>
    api<PagedResult<SessionListItem>>(`/api/sessions${qs(params)}`),
  get: (id: string) => api<SessionDetail>(`/api/sessions/${id}`),
  live: () => api<LiveStats>('/api/live/stats'),
};

export const analyticsApi = {
  overview: (q: AnalyticsQuery = {}) => api<OverviewDto>(`/api/analytics/overview${qs(q as any)}`),
  departments: (q: AnalyticsQuery = {}) => api<DepartmentAnalytics[]>(`/api/analytics/departments${qs(q as any)}`),
  categories: (q: AnalyticsQuery = {}) => api<CategoryAnalytics[]>(`/api/analytics/categories${qs(q as any)}`),
  question: (formQuestionId: string, q: AnalyticsQuery = {}) => api<QuestionAnalytics>(`/api/analytics/questions/${formQuestionId}${qs(q as any)}`),
  emerging: () => api<EmergingIssue[]>('/api/analytics/emerging'),
  compare: () => api<CompanyComparison[]>('/api/analytics/compare'),
  formQuestions: (formId?: string) => api<FormQuestionBrief[]>(`/api/analytics/form-questions${qs({ formId })}`),
  async formExportExcel(formId?: string, title?: string) {
    const blob = await api<Blob>(`/api/analytics/form-export${qs({ formId })}`, { responseType: 'blob' });
    downloadBlob(blob, excelFileName(title));
  },
};

export const reportsApi = {
  async export(type: string, format: 'csv' | 'xlsx' | 'pdf', opts: { formId?: string; from?: string; to?: string; sessionId?: string } = {}) {
    const blob = await api<Blob>(`/api/reports/export${qs({ type, format, ...opts })}`, { responseType: 'blob' });
    const ext = format === 'xlsx' ? 'xlsx' : format === 'pdf' ? 'pdf' : 'csv';
    const names: Record<string, string> = {
      overview: 'analytics-overview', responses: 'responses', departments: 'department-report', categories: 'category-report',
      quizzes: 'quiz-results', audit: 'audit-log', session: 'session-report',
    };
    downloadBlob(blob, `${names[type] || type}-${new Date().toISOString().slice(0, 10)}.${ext}`);
  },
};

export const auditApi = {
  list: (params: { search?: string; action?: string; from?: string; to?: string; page?: number; pageSize?: number }) =>
    api<{ items: AuditLogItem[]; total: number; page: number; pageSize: number }>(`/api/audit${qs(params)}`),
};

// ── AI Import ──
export const importsApi = {
  upload: (title: string, files: File[]) => {
    const fd = new FormData();
    fd.append('title', title);
    files.forEach(f => fd.append('files', f));
    return api<ImportJobDetail>('/api/imports', { method: 'POST', formData: fd });
  },
  list: (status?: string) => api<ImportJobListItem[]>(`/api/imports${qs({ status })}`),
  get: (id: string) => api<ImportJobDetail>(`/api/imports/${id}`),
  resume: (id: string) => api(`/api/imports/${id}/resume`, { method: 'POST' }),
  updateDraft: (id: string, draftId: string, body: ImportDraftUpdateRequest) => api<ImportDraft>(`/api/imports/${id}/drafts/${draftId}`, { method: 'PUT', body }),
  approve: (id: string, draftId: string) => api<ImportJobDetail>(`/api/imports/${id}/drafts/${draftId}/approve`, { method: 'POST' }),
  reject: (id: string, draftId: string) => api<ImportJobDetail>(`/api/imports/${id}/drafts/${draftId}/reject`, { method: 'POST' }),
  approveBulk: (id: string, draftIds: string[]) => api<ImportJobDetail>(`/api/imports/${id}/drafts/approve-bulk`, { method: 'POST', body: draftIds }),
  merge: (id: string, draftId: string, intoDraftId: string) => api<ImportJobDetail>(`/api/imports/${id}/drafts/${draftId}/merge`, { method: 'POST', body: { intoDraftId } }),
  split: (id: string, draftId: string, body: { newCleanedText: string; newDescription?: string; newPrimaryCategoryId?: string }) =>
    api<ImportJobDetail>(`/api/imports/${id}/drafts/${draftId}/split`, { method: 'POST', body }),
  advance: (id: string) => api<ImportJobDetail>(`/api/imports/${id}/advance`, { method: 'POST' }),
  confirmCategories: (id: string, body: any) => api<ImportJobDetail>(`/api/imports/${id}/confirm-categories`, { method: 'POST', body }),
  confirmAnswers: (id: string) => api<ImportJobDetail>(`/api/imports/${id}/confirm-answers`, { method: 'POST' }),
  finalize: (id: string, body: FinalizeImportRequest) => api<FinalizeImportResult>(`/api/imports/${id}/finalize`, { method: 'POST', body }),
};

// ── Settings ──
export const settingsApi = {
  company: () => api<{ company: CompanyDto; settings: Record<string, string | null> }>('/api/settings/company'),
  updateCompany: (values: Record<string, string | null>) => api<{ settings: Record<string, string | null> }>('/api/settings/company', { method: 'PUT', body: values }),
  ai: () => api<AiSettings>('/api/settings/ai'),
  updateAi: (body: any) => api<AiSettings>('/api/settings/ai', { method: 'PUT', body }),
  testAi: () => api<{ ok: boolean; message: string }>('/api/settings/ai/test', { method: 'POST' }),
};

// ── Files ──
export const filesApi = {
  upload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api<{ id: string; url: string; name: string; size: number; contentType: string }>('/api/files', { method: 'POST', formData: fd });
  },
  fileUrl: (id: string) => `/api/files/${id}`,
};
