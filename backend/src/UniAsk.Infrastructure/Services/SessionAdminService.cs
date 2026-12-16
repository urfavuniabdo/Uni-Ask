using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Application.Evaluation;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class SessionAdminService
{
    private readonly UniAskDbContext _db;

    public SessionAdminService(UniAskDbContext db) => _db = db;

    public async Task<PagedResult<SessionListItemDto>> ListAsync(Guid? formId, string? status, Guid? departmentId, string? anonymous, string? from, string? to,
        string? search, int? page, int? pageSize)
    {
        var (p, size) = Paging.Normalize(page, pageSize, 20);
        var q = BuildSessionQuery(formId, status, departmentId, anonymous, from, to);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            q = q.Where(x => (x.Participant != null && ((x.Participant.FullName != null && x.Participant.FullName.Contains(s)) || (x.Participant.Phone != null && x.Participant.Phone.Contains(s))))
                            || (x.AnonymousId != null && x.AnonymousId.Contains(s)));
        }
        var total = await q.CountAsync();
        var rows = await q.OrderByDescending(x => x.StartedAt).Skip((p - 1) * size).Take(size)
            .Select(x => new
            {
                // Do not call IgnoreQueryFilters() inside this projection: EF disables query filters for the whole query,
                // which would leak other tenants' sessions. Forms of the caller's company are visible with the normal filter.
                x.Id, x.FormId, FormTitle = _db.Forms.Where(f => f.Id == x.FormId).Select(f => f.Title).FirstOrDefault() ?? "",
                FormType = _db.Forms.Where(f => f.Id == x.FormId).Select(f => f.Type).FirstOrDefault(),
                ParticipantName = x.Participant != null ? x.Participant.FullName : null,
                x.AnonymousId, x.DepartmentId, x.Status, x.StartedAt, x.SubmittedAt, x.DurationSeconds, x.CompletionPercent,
                x.TotalScore, x.MaxScore, x.Percentage, x.IsPassed, x.AnsweredQuestions, x.TotalQuestions, x.AttemptNumber
            }).ToListAsync();
        var depIds = rows.Where(r => r.DepartmentId != null).Select(r => r.DepartmentId!.Value).Distinct().ToList();
        var deps = await _db.Departments.IgnoreQueryFilters().AsNoTracking().Where(d => depIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Name);
        var items = rows.Select(r => new SessionListItemDto(r.Id, r.FormId, r.FormTitle, r.FormType.ToString(), r.ParticipantName, r.AnonymousId,
            r.ParticipantName == null && r.AnonymousId != null, r.DepartmentId != null ? deps.GetValueOrDefault(r.DepartmentId.Value) : null, r.Status.ToString(),
            r.StartedAt, r.SubmittedAt, r.DurationSeconds, r.CompletionPercent, r.TotalScore, r.MaxScore, r.Percentage, r.IsPassed,
            r.AnsweredQuestions, r.TotalQuestions, r.AttemptNumber)).ToArray();
        return new PagedResult<SessionListItemDto>(items, total, p, size);
    }

    private IQueryable<FormSession> BuildSessionQuery(Guid? formId, string? status, Guid? departmentId, string? anonymous, string? from, string? to)
    {
        var q = _db.FormSessions.AsNoTracking().Include(s => s.Participant).AsQueryable();
        if (formId != null) q = q.Where(s => s.FormId == formId);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<SessionStatus>(status, true, out var st)) q = q.Where(s => s.Status == st);
        if (departmentId != null) q = q.Where(s => s.DepartmentId == departmentId);
        if (string.Equals(anonymous, "true", StringComparison.OrdinalIgnoreCase)) q = q.Where(s => s.ParticipantId == null);
        if (string.Equals(anonymous, "false", StringComparison.OrdinalIgnoreCase)) q = q.Where(s => s.ParticipantId != null);
        if (DateTime.TryParse(from, out var f)) { var fd = DateTime.SpecifyKind(f.Date, DateTimeKind.Utc); q = q.Where(s => s.StartedAt >= fd); }
        if (DateTime.TryParse(to, out var t)) { var td = DateTime.SpecifyKind(t.Date, DateTimeKind.Utc).AddDays(1); q = q.Where(s => s.StartedAt < td); }
        return q;
    }

    public async Task<SessionDetailDto> GetDetailAsync(Guid id)
    {
        var s = await _db.FormSessions.AsNoTracking().Include(x => x.Participant).ThenInclude(p => p!.FieldValues)
            .FirstOrDefaultAsync(x => x.Id == id) ?? throw AppException.NotFound("الجلسة غير موجودة");
        var form = await _db.Forms.AsNoTracking().FirstOrDefaultAsync(f => f.Id == s.FormId) ?? throw AppException.NotFound("النموذج غير موجود");
        var version = await _db.FormVersions.AsNoTracking()
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Options)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Categories).ThenInclude(c => c.Category)
            .FirstAsync(v => v.Id == s.FormVersionId);

        var answers = await _db.SessionAnswers.AsNoTracking().Where(a => a.SessionId == id).ToListAsync();
        var versions = await _db.AnswerVersions.AsNoTracking().Where(v => v.SessionId == id).OrderBy(v => v.VersionNumber).ToListAsync();
        var choices = await _db.AnswerChoices.AsNoTracking().Where(c => c.SessionId == id).ToListAsync();
        var events = await _db.SessionEvents.AsNoTracking().Where(e => e.SessionId == id).OrderBy(e => e.OccurredAt).ThenBy(e => e.Id).ToListAsync();

        var participant = s.Participant;
        Department? dep = null;
        if (s.DepartmentId != null) dep = await _db.Departments.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(d => d.Id == s.DepartmentId);
        ParticipantDetailDto? participantDto = null;
        if (participant != null)
        {
            participantDto = new ParticipantDetailDto(participant.Id, participant.FullName, participant.Phone, participant.Email, participant.EmployeeId,
                participant.DepartmentId, dep?.Name, participant.FieldValues.ToDictionary(f => f.FieldKey, f => f.Value ?? ""));
        }

        var answerDtos = version.Questions.OrderBy(q => q.Order).Select(fq =>
        {
            var qv = fq.QuestionVersion!;
            var a = answers.FirstOrDefault(x => x.FormQuestionId == fq.Id);
            var av = versions.Where(v => v.FormQuestionId == fq.Id).OrderBy(v => v.VersionNumber).ToList();
            var display = av.LastOrDefault(v => v.DisplayValue != null)?.DisplayValue;
            if (display == null && a?.IsAnswered == true)
            {
                if (a.NumericValue != null) display = a.NumericValue.Value.ToString("0.####");
                else if (a.AnswerText != null) display = a.AnswerText;
                else if (choices.Any(c => c.SessionAnswerId == a.Id))
                    display = string.Join("، ", qv.Options.Where(o => choices.Where(c => c.SessionAnswerId == a.Id).Select(c => c.QuestionOptionId).Contains(o.Id)).Select(o => o.Text));
            }
            return new SessionAnswerDetailDto(fq.Id, fq.Order, fq.TitleOverride ?? qv.Title, qv.Type.ToString(), a?.IsAnswered == true, display, a?.Score, a?.MaxScore,
                a?.IsCorrect, a?.FirstAnsweredAt, a?.LastAnsweredAt, a?.AnswerDurationSeconds,
                av.Select(v => new AnswerVersionDto(v.VersionNumber, v.EventType.ToString(), v.DisplayValue ?? v.AnswerText ?? v.NumericValue?.ToString("0.####"),
                    v.AnswerText, v.NumericValue, v.BoolValue, v.SelectedOptionIdsJson, v.CreatedAt)).ToArray(),
                qv.Categories.Where(c => c.Category != null).Select(c => c.Category!.Name).ToArray());
        }).ToArray();

        var titleByQuestion = version.Questions.ToDictionary(q => q.Id, q => q.TitleOverride ?? q.QuestionVersion!.Title);
        var eventDtos = events.Select(e => new SessionEventDto(e.Id, e.Type, e.FormQuestionId,
            e.FormQuestionId != null ? titleByQuestion.GetValueOrDefault(e.FormQuestionId.Value) : null, e.DataJson, e.OccurredAt)).ToArray();

        SessionResultDetailDto? resultDto = null;
        var quiz = await _db.QuizResults.AsNoTracking().FirstOrDefaultAsync(r => r.SessionId == id);
        if (quiz != null)
        {
            resultDto = new SessionResultDetailDto(quiz.TotalScore, quiz.MaxScore, quiz.Percentage, quiz.IsPassed, quiz.PerformanceLevelName,
                quiz.CorrectCount, quiz.IncorrectCount, quiz.UnansweredCount, quiz.RequiresManualReview,
                ParseDict(quiz.CategoryScoresJson), ParseDict(quiz.DifficultyScoresJson));
        }

        return new SessionDetailDto(s.Id, s.FormId, form.Title, form.Type.ToString(), version.VersionNumber, participantDto, s.AnonymousId, s.ParticipantId == null,
            dep?.Name, s.Status.ToString(), s.StartedAt, s.SubmittedAt, s.ExpiresAt, s.LastActivityAt, s.DurationSeconds, s.CompletionPercent,
            s.TotalQuestions, s.AnsweredQuestions, s.AttemptNumber, s.TotalScore, s.MaxScore, s.Percentage, s.IsPassed,
            s.IpAddress, s.Browser, s.DeviceType, s.TechnicalInfo, answerDtos, eventDtos, resultDto);
    }

    private static Dictionary<string, decimal> ParseDict(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return System.Text.Json.JsonSerializer.Deserialize<Dictionary<string, decimal>>(json) ?? new(); } catch { return new(); }
    }

    public async Task<LiveStatsDto> LiveStatsAsync()
    {
        var now = DateTime.UtcNow;
        var today = now.Date;
        var companyId = _db.TenantId;
        var sessions = await _db.FormSessions.AsNoTracking()
            .Where(s => s.Status == SessionStatus.InProgress || s.StartedAt >= today.AddDays(-1) || (s.SubmittedAt != null && s.SubmittedAt >= today) || s.Status == SessionStatus.Abandoned && s.LastActivityAt >= today.AddDays(-1))
            .Select(s => new { s.Id, s.Status, s.StartedAt, s.SubmittedAt, s.LastActivityAt, s.DurationSeconds }).ToListAsync();

        var active = sessions.Count(s => s.Status == SessionStatus.InProgress);
        var startedToday = sessions.Count(s => s.StartedAt >= today);
        var completedToday = sessions.Count(s => s.SubmittedAt != null && s.SubmittedAt >= today);
        var abandonedToday = sessions.Count(s => s.Status == SessionStatus.Abandoned && s.LastActivityAt >= today);
        var durations = sessions.Where(s => s.Status == SessionStatus.Submitted && s.DurationSeconds != null).Select(s => (double)s.DurationSeconds!.Value).ToList();
        var finished = sessions.Count(s => s.Status is SessionStatus.Submitted or SessionStatus.Abandoned or SessionStatus.Expired);
        var completed = sessions.Count(s => s.Status == SessionStatus.Submitted);
        var answersLastHour = await _db.SessionEvents.AsNoTracking().CountAsync(e => e.CompanyId == companyId &&
            (e.Type == SessionEventTypes.QuestionAnswered || e.Type == SessionEventTypes.AnswerModified) && e.OccurredAt >= now.AddHours(-1));

        var recentEvents = await _db.SessionEvents.AsNoTracking().Where(e => e.CompanyId == companyId)
            .OrderByDescending(e => e.OccurredAt).ThenByDescending(e => e.Id).Take(25).ToListAsync();
        var sessionIds = recentEvents.Select(e => e.SessionId).Distinct().ToList();
        var sessionInfos = await _db.FormSessions.AsNoTracking().Where(s => sessionIds.Contains(s.Id))
            .Select(s => new { s.Id, s.FormId, s.AnonymousId, s.DepartmentId, ParticipantName = s.Participant != null ? s.Participant.FullName : null }).ToListAsync();
        var formIds = sessionInfos.Select(s => s.FormId).Distinct().ToList();
        var formTitles = await _db.Forms.IgnoreQueryFilters().AsNoTracking().Where(f => formIds.Contains(f.Id)).ToDictionaryAsync(f => f.Id, f => f.Title);
        var depIds = sessionInfos.Where(s => s.DepartmentId != null).Select(s => s.DepartmentId!.Value).Distinct().ToList();
        var deps = await _db.Departments.IgnoreQueryFilters().AsNoTracking().Where(d => depIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, d => d.Name);
        var qIds = recentEvents.Where(e => e.FormQuestionId != null).Select(e => e.FormQuestionId!.Value).Distinct().ToList();
        var qTitles = await _db.FormQuestions.AsNoTracking().Where(q => qIds.Contains(q.Id))
            .Select(q => new { q.Id, Title = q.TitleOverride ?? q.QuestionVersion!.Title }).ToDictionaryAsync(x => x.Id, x => x.Title);

        var recent = recentEvents.Select(e =>
        {
            var info = sessionInfos.FirstOrDefault(s => s.Id == e.SessionId);
            return new LiveActivityDto(e.SessionId, info != null ? formTitles.GetValueOrDefault(info.FormId, "") : "",
                info?.ParticipantName ?? "مشارك مجهول", info?.AnonymousId != null && info.ParticipantName == null,
                info?.DepartmentId != null ? deps.GetValueOrDefault(info.DepartmentId.Value) : null, e.Type,
                e.FormQuestionId != null ? qTitles.GetValueOrDefault(e.FormQuestionId.Value) : null, e.OccurredAt);
        }).ToArray();

        return new LiveStatsDto(active, startedToday, completedToday, abandonedToday,
            durations.Count > 0 ? Math.Round(durations.Average(), 1) : 0,
            finished > 0 ? Math.Round((double)completed / finished * 100, 1) : 0, answersLastHour, recent);
    }
}
