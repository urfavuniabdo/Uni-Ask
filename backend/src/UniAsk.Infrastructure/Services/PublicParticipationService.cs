using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Application.Evaluation;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class PublicParticipationService
{
    private readonly UniAskDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IRealtimeNotifier _realtime;
    private readonly IFileStorage _files;

    private static readonly HashSet<string> ClientEventWhitelist = new()
    {
        SessionEventTypes.FormOpened, SessionEventTypes.IntroductionViewed, SessionEventTypes.QuestionDisplayed,
        SessionEventTypes.NavigatedNext, SessionEventTypes.NavigatedPrevious, SessionEventTypes.SectionOpened,
        SessionEventTypes.FileUploaded, SessionEventTypes.FormPaused, SessionEventTypes.FormResumed,
        SessionEventTypes.ConnectionInterrupted, SessionEventTypes.ValidationError
    };

    public PublicParticipationService(UniAskDbContext db, ITenantContext tenant, IRealtimeNotifier realtime, IFileStorage files)
    {
        _db = db;
        _tenant = tenant;
        _realtime = realtime;
        _files = files;
    }

    // ─────────────────────── Loading / availability ───────────────────────
    private async Task<Form> LoadFormByTokenAsync(string token)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 80) throw AppException.NotFound("الرابط غير صالح");
        var form = await _db.Forms.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(f => f.PublicToken == token && !f.IsDeleted);
        if (form == null || form.CurrentVersionId == null) throw AppException.NotFound("النموذج غير موجود");
        _tenant.CompanyId = form.CompanyId;
        return form;
    }

    private Task<FormVersion> LoadVersionGraphAsync(Guid versionId) =>
        _db.FormVersions.AsNoTracking()
            .Include(v => v.Sections).Include(v => v.ParticipantFields).Include(v => v.PerformanceLevels)
            .Include(v => v.Questions).ThenInclude(q => q.Conditions)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Options)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.MatrixRows)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Categories).ThenInclude(c => c.Category)
            .FirstAsync(v => v.Id == versionId);

    private async Task<(string status, string? message)> AvailabilityAsync(Form form, FormVersion version, DateTime now)
    {
        if (form.Status == FormStatus.Archived) return ("closed", "تم أرشفة هذا النموذج");
        if (!form.TokenEnabled) return ("disabled", "تم تعطيل رابط المشاركة");
        if (form.TokenExpiresAt != null && form.TokenExpiresAt < now) return ("expired", "انتهت صلاحية رابط المشاركة");
        if (form.Status == FormStatus.Draft) return ("notfound", "النموذج غير متاح");
        if (form.Status == FormStatus.Paused) return ("paused", "تم إيقاف استقبال المشاركات مؤقتًا");
        if (form.Status == FormStatus.Closed) return ("closed", "تم إغلاق النموذج");
        if (version.StartAt != null && version.StartAt > now) return ("notstarted", "لم يبدأ النموذج بعد");
        if (version.EndAt != null && version.EndAt < now) return ("ended", "انتهت مدة المشاركة في النموذج");
        if (form.MaxResponses != null)
        {
            var count = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.FormId == form.Id && (s.Status == SessionStatus.Submitted || s.Status == SessionStatus.Expired));
            if (count >= form.MaxResponses) return ("maxed", "تم الوصول إلى الحد الأقصى لعدد المشاركات");
        }
        return ("open", null);
    }

    public async Task<PublicFormDto> GetPublicFormAsync(string token)
    {
        var form = await LoadFormByTokenAsync(token);
        var version = await LoadVersionGraphAsync(form.CurrentVersionId!.Value);
        var (availability, message) = await AvailabilityAsync(form, version, DateTime.UtcNow);
        var departments = availability == "open"
            ? await _db.Departments.AsNoTracking().Where(d => d.IsActive).OrderBy(d => d.Name).Select(d => new DepartmentOptionDto(d.Id, d.Name)).ToArrayAsync()
            : Array.Empty<DepartmentOptionDto>();

        var rnd = new Random();
        var questions = version.Questions.OrderBy(q => q.Order).ToList();
        if (version.RandomizeQuestions && availability == "open") questions = questions.OrderBy(_ => rnd.Next()).ToList();

        var dto = new PublicFormDto(form.PublicToken, version.Title, version.Description, form.Type.ToString(), version.CoverImageUrl, version.LogoUrl,
            version.Theme, version.PrimaryColor, version.SecondaryColor, version.BackgroundStyle, version.FontFamily,
            version.WelcomeTitle, version.WelcomeMessage, version.CompletionTitle, version.CompletionMessage, version.ThankYouMessage,
            version.StartAt, version.EndAt, version.TotalTimeLimitMinutes, version.PerQuestionTimeLimitSeconds, version.ShowCountdown, version.AllowAnonymous,
            form.AllowMultipleAttempts, version.AllowReview, version.AllowBackwardNavigation, version.OneQuestionPerPage, version.ShowProgress, version.ShowQuestionNumbers, version.AllowResume, version.MaxAttempts,
            version.ParticipantFields.OrderBy(f => f.Order).Where(f => f.Mode != FieldMode.Disabled)
                .Select(f => new PublicParticipantFieldDto(f.FieldKey, f.Label, f.Mode.ToString(), f.IsCustom, f.Order)).ToArray(),
            departments,
            version.Sections.OrderBy(s => s.Order).Select(s => new FormSectionDto(s.Id, s.Title, s.Description, s.Instructions, s.Order)).ToArray(),
            availability != "open" ? Array.Empty<PublicQuestionDto>() : questions.Select(fq => MapPublicQuestion(fq, version)).ToArray(),
            availability, message);
        return dto;
    }

    private static PublicQuestionDto MapPublicQuestion(FormQuestion fq, FormVersion version)
    {
        var qv = fq.QuestionVersion!;
        var options = qv.Options.OrderBy(o => o.Order).ToList();
        if (version.RandomizeOptions || fq.ShuffleOptions) options = options.OrderBy(_ => Random.Shared.Next()).ToList();
        return new PublicQuestionDto(fq.Id, fq.Order, fq.SectionId, qv.Type.ToString(), fq.TitleOverride ?? qv.Title, qv.Description, qv.Instructions,
            qv.ImageUrl, qv.AttachmentUrl, fq.IsRequired,
            options.Select(o => new PublicOptionDto(o.Id, o.Text, o.Description, o.ImageUrl)).ToArray(),
            qv.MatrixRows.OrderBy(r => r.Order).Select(r => new PublicMatrixRowDto(r.Id, r.Label, r.Description)).ToArray(),
            qv.ScaleMin, qv.ScaleMax, qv.ScaleMinLabel, qv.ScaleMaxLabel,
            fq.TimeLimitSeconds ?? version.PerQuestionTimeLimitSeconds, qv.ValidationJson,
            fq.Conditions.Select(c => new FormQuestionConditionDto(c.Id, c.DependsOnFormQuestionId, c.Operator.ToString(), c.Value, c.HideWhenMatched)).ToArray(),
            qv.ExpectedSeconds);
    }

    // ─────────────────────── Session start / resume ───────────────────────
    public async Task<StartSessionResponse> StartSessionAsync(string token, StartSessionRequest req)
    {
        var form = await LoadFormByTokenAsync(token);
        var version = await LoadVersionGraphAsync(form.CurrentVersionId!.Value);
        var now = DateTime.UtcNow;
        var (availability, message) = await AvailabilityAsync(form, version, now);
        if (availability == "notstarted" && version.StartAt != null)
        {
            // allow pre-registration only when actually open; block otherwise
        }
        if (availability != "open") throw new AppException(message ?? "النموذج غير متاح للمشاركة", 409);

        if (req.Anonymous && !version.AllowAnonymous)
            throw AppException.BadRequest("هذا النموذج لا يسمح بالمشاركة المجهولة. أدخل بيانات المشارك للمتابعة");
        if (req.Anonymous && form.Type == FormType.Quiz && !version.AllowAnonymous)
            throw AppException.Forbidden("الاختبارات تتطلب تسجيل بيانات المشارك");

        var companyId = form.CompanyId;
        Participant? participant = null;
        Guid? departmentId = null;
        string? anonymousId = null;
        var sessionToken = TokenGenerator.NewToken(32);

        if (!req.Anonymous)
        {
            ValidateParticipantFields(version, req);
            if (req.DepartmentId != null)
            {
                var dep = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId && d.IsActive);
                if (dep == null) throw AppException.BadRequest("القسم المحدد غير صالح");
                departmentId = dep.Id;
            }
            var phone = req.Phone?.Trim();
            var email = req.Email?.Trim();
            var empId = req.EmployeeId?.Trim();
            var fullName = req.FullName?.Trim();

            if (phone != null) participant = await _db.Participants.FirstOrDefaultAsync(p => p.Phone == phone);
            if (participant == null && email != null) participant = await _db.Participants.FirstOrDefaultAsync(p => p.Email == email);
            if (participant == null && empId != null) participant = await _db.Participants.FirstOrDefaultAsync(p => p.EmployeeId == empId);
            if (participant == null)
            {
                participant = new Participant { CompanyId = companyId };
                _db.Participants.Add(participant);
            }
            if (fullName != null) participant.FullName = fullName;
            if (phone != null) participant.Phone = phone;
            if (email != null) participant.Email = email;
            if (empId != null) participant.EmployeeId = empId;
            if (departmentId != null) participant.DepartmentId = departmentId;
            else if (participant.DepartmentId != null)
            {
                var existingDep = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == participant.DepartmentId);
                departmentId = existingDep?.Id;
            }
            await _db.SaveChangesAsync();

            // Custom participant field values
            var customFields = version.ParticipantFields.Where(f => f.IsCustom && f.Mode != FieldMode.Disabled).ToList();
            foreach (var cf in customFields)
            {
                if (req.CustomFields == null || !req.CustomFields.TryGetValue(cf.FieldKey, out var value) || string.IsNullOrWhiteSpace(value)) continue;
                var existingVal = await _db.ParticipantFieldValues.FirstOrDefaultAsync(v => v.ParticipantId == participant.Id && v.FieldKey == cf.FieldKey);
                if (existingVal == null) _db.ParticipantFieldValues.Add(new ParticipantFieldValue { ParticipantId = participant.Id, CompanyId = companyId, FieldKey = cf.FieldKey, Value = value.Trim() });
                else existingVal.Value = value.Trim();
            }
            await _db.SaveChangesAsync();

            var priorCount = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.FormId == form.Id && s.ParticipantId == participant.Id);
            var completedAttempts = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.FormId == form.Id && s.ParticipantId == participant.Id && (s.Status == SessionStatus.Submitted || s.Status == SessionStatus.Expired));
            var allowedAttempts = form.AllowMultipleAttempts ? (version.MaxAttempts ?? int.MaxValue) : 1;
            if (completedAttempts >= allowedAttempts)
                throw new AppException("لقد استنفدت عدد المحاولات المسموح بها لهذا النموذج", 409);

            // Resume an in-progress session when allowed.
            if (version.AllowResume)
            {
                var open = await _db.FormSessions.FirstOrDefaultAsync(s => s.FormId == form.Id && s.ParticipantId == participant.Id && s.Status == SessionStatus.InProgress);
                if (open != null)
                {
                    open.LastActivityAt = now;
                    _db.SessionEvents.Add(NewEvent(companyId, open.Id, SessionEventTypes.FormResumed));
                    await _db.SaveChangesAsync();
                    await NotifyAsync(companyId, version.Title, open, "FormResumed", null, participant.FullName, false, null);
                    return new StartSessionResponse(open.SessionToken, true, "open", await BuildStateAsync(open, form, version));
                }
            }

            var session = CreateSession(form, version, now, sessionToken, participant.Id, null, departmentId, priorCount + 1, req);
            _db.FormSessions.Add(session);
            _db.SessionEvents.AddRange(
                NewEvent(companyId, session.Id, SessionEventTypes.SessionCreated),
                NewEvent(companyId, session.Id, SessionEventTypes.FormOpened),
                NewEvent(companyId, session.Id, SessionEventTypes.ParticipantInfoEntered, data: new { identified = true }),
                NewEvent(companyId, session.Id, SessionEventTypes.FormStarted));
            await _db.SaveChangesAsync();
            await NotifyAsync(companyId, version.Title, session, "SessionStarted", null, participant.FullName, false, null);
            return new StartSessionResponse(sessionToken, false, "open", await BuildStateAsync(session, form, version));
        }
        else
        {
            anonymousId = string.IsNullOrWhiteSpace(req.ClientId) ? "ANON-" + TokenGenerator.NewToken(9).ToUpperInvariant() : "CL-" + Truncate(req.ClientId.Trim(), 60);
            var priorCount = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.FormId == form.Id && s.AnonymousId == anonymousId);
            // Anonymous attempt limiting is per browser/device (public client id).
            if (!form.AllowMultipleAttempts)
            {
                var anonCompleted = await _db.FormSessions.IgnoreQueryFilters().CountAsync(s => s.FormId == form.Id && s.AnonymousId == anonymousId && (s.Status == SessionStatus.Submitted || s.Status == SessionStatus.Expired));
                if (anonCompleted >= 1) throw new AppException("المشاركة المجهولة مسموحة مرة واحدة فقط لهذا النموذج", 409);
            }
            var session = CreateSession(form, version, now, sessionToken, null, anonymousId, null, 1, req);
            _db.FormSessions.Add(session);
            _db.SessionEvents.AddRange(
                NewEvent(companyId, session.Id, SessionEventTypes.SessionCreated, data: new { anonymous = true }),
                NewEvent(companyId, session.Id, SessionEventTypes.FormOpened),
                NewEvent(companyId, session.Id, SessionEventTypes.FormStarted));
            await _db.SaveChangesAsync();
            await NotifyAsync(companyId, version.Title, session, "SessionStarted", null, "مشارك مجهول", true, null);
            return new StartSessionResponse(sessionToken, false, "open", await BuildStateAsync(session, form, version));
        }
    }

    private static void ValidateParticipantFields(FormVersion version, StartSessionRequest req)
    {
        var errors = new List<string>();
        foreach (var f in version.ParticipantFields.Where(f => f.Mode == FieldMode.Required))
        {
            var missing = f.FieldKey switch
            {
                StandardParticipantFields.FullName => string.IsNullOrWhiteSpace(req.FullName),
                StandardParticipantFields.Phone => string.IsNullOrWhiteSpace(req.Phone),
                StandardParticipantFields.Department => req.DepartmentId == null,
                StandardParticipantFields.EmployeeId => string.IsNullOrWhiteSpace(req.EmployeeId),
                StandardParticipantFields.Email => string.IsNullOrWhiteSpace(req.Email),
                _ => req.CustomFields == null || !req.CustomFields.TryGetValue(f.FieldKey, out var v) || string.IsNullOrWhiteSpace(v)
            };
            if (missing) errors.Add($"حقل «{f.Label}» مطلوب");
        }
        if (!string.IsNullOrWhiteSpace(req.Email) && !req.Email.Contains('@')) errors.Add("البريد الإلكتروني غير صالح");
        if (errors.Count > 0) throw AppException.BadRequest(string.Join(" | ", errors));
    }

    private static FormSession CreateSession(Form form, FormVersion version, DateTime now, string sessionToken, Guid? participantId, string? anonymousId,
        Guid? departmentId, int attemptNumber, StartSessionRequest req)
    {
        DateTime? expires = null;
        if (version.TotalTimeLimitMinutes is > 0)
        {
            expires = now.AddMinutes(version.TotalTimeLimitMinutes.Value);
            if (version.EndAt != null && version.EndAt < expires) expires = version.EndAt;
        }
        else if (version.EndAt != null) expires = version.EndAt;

        return new FormSession
        {
            CompanyId = form.CompanyId, FormId = form.Id, FormVersionId = version.Id, ParticipantId = participantId, AnonymousId = anonymousId,
            DepartmentId = departmentId, SessionToken = sessionToken, Status = SessionStatus.InProgress, StartedAt = now, LastActivityAt = now,
            ExpiresAt = expires, TotalQuestions = version.Questions.Count, AttemptNumber = attemptNumber,
            Browser = Truncate(req.Browser, 120), DeviceType = Truncate(req.DeviceType, 40), TechnicalInfo = Truncate(req.TechnicalInfo, 1000),
            IpAddress = null // IP is not stored by default (privacy); enable via company policy when legally permitted.
        };
    }

    private static string? Truncate(string? value, int max) => string.IsNullOrWhiteSpace(value) ? null : (value.Length <= max ? value : value[..max]);

    // ─────────────────────── Session state ───────────────────────
    private async Task<(FormSession session, Form form, FormVersion version)> LoadSessionAsync(string sessionToken, bool tracking)
    {
        var session = await _db.FormSessions.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(s => s.SessionToken == sessionToken)
                      ?? throw AppException.NotFound("الجلسة غير موجودة");
        _tenant.CompanyId = session.CompanyId;
        if (tracking)
        {
            _db.ChangeTracker.Clear();
            session = await _db.FormSessions.FirstAsync(s => s.Id == session.Id);
        }
        var form = await _db.Forms.AsNoTracking().FirstOrDefaultAsync(f => f.Id == session.FormId) ?? throw AppException.NotFound("النموذج غير موجود");
        var version = await LoadVersionGraphAsync(session.FormVersionId);
        return (session, form, version);
    }

    public async Task<PublicSessionStateDto> GetSessionStateAsync(string sessionToken)
    {
        var (session, form, version) = await LoadSessionAsync(sessionToken, tracking: false);
        if (await HandleExpiryIfNeededAsync(session.SessionToken))
        {
            (session, form, version) = await LoadSessionAsync(sessionToken, tracking: false);
        }
        return await BuildStateAsync(session, form, version);
    }

    private async Task<PublicSessionStateDto> BuildStateAsync(FormSession session, Form form, FormVersion version)
    {
        var answers = await _db.SessionAnswers.AsNoTracking().Where(a => a.SessionId == session.Id).ToListAsync();
        var choices = await _db.AnswerChoices.AsNoTracking().Where(c => c.SessionId == session.Id).ToListAsync();
        var answerDtos = answers.Select(a => new PublicAnswerStateDto(a.FormQuestionId, a.IsAnswered,
            a.AnswerText, a.NumericValue, a.BoolValue, a.DateValue,
            choices.Where(c => c.SessionAnswerId == a.Id).Select(c => c.QuestionOptionId).ToArray(), a.JsonValue)).ToArray();

        PublicResultDto? result = null;
        if (session.Status == SessionStatus.Submitted && version.ShowResultsImmediately)
            result = await BuildResultAsync(session, version);

        int? remaining = null;
        if (session.Status == SessionStatus.InProgress && session.ExpiresAt != null)
            remaining = Math.Max(0, (int)Math.Ceiling((session.ExpiresAt.Value - DateTime.UtcNow).TotalSeconds));

        return new PublicSessionStateDto(session.SessionToken, session.Status.ToString(), session.StartedAt, session.SubmittedAt, session.ExpiresAt,
            remaining, session.CurrentQuestionIndex, session.TotalQuestions, session.AnsweredQuestions, session.Status == SessionStatus.InProgress, answerDtos, result);
    }

    private async Task<PublicResultDto?> BuildResultAsync(FormSession session, FormVersion version)
    {
        var quiz = await _db.QuizResults.AsNoTracking().FirstOrDefaultAsync(q => q.SessionId == session.Id);
        if (quiz == null) return null;
        var catScores = string.IsNullOrWhiteSpace(quiz.CategoryScoresJson) ? new Dictionary<string, decimal>() : JsonSerializer.Deserialize<Dictionary<string, decimal>>(quiz.CategoryScoresJson!) ?? new();
        PublicQuestionResultDto[]? details = null;
        if (version.ShowCorrectAnswers || version.ShowExplanations)
        {
            var fqs = version.Questions.OrderBy(q => q.Order).ToList();
            var answers = await _db.SessionAnswers.AsNoTracking().Include(a => a.Choices).Where(a => a.SessionId == session.Id).ToDictionaryAsync(a => a.FormQuestionId);
            details = fqs.Select(fq =>
            {
                var qv = fq.QuestionVersion!;
                answers.TryGetValue(fq.Id, out var ans);
                var correct = qv.Options.Where(o => o.IsCorrect).Select(o => o.Text).ToArray();
                return new PublicQuestionResultDto(fq.Id, ans?.IsAnswered == true, ans?.IsCorrect, ans?.Score, ans?.MaxScore,
                    version.ShowCorrectAnswers && correct.Length > 0 ? string.Join(" | ", correct) : null,
                    version.ShowExplanations ? qv.Description : null);
            }).ToArray();
        }
        return new PublicResultDto(quiz.TotalScore, quiz.MaxScore, quiz.Percentage, quiz.IsPassed, quiz.PerformanceLevelName,
            quiz.CorrectCount, quiz.IncorrectCount, quiz.UnansweredCount, catScores, details);
    }

    // ─────────────────────── Expiry & submission ───────────────────────
    /// <summary>Used by the background session monitor to finalize or expire timed-out sessions.</summary>
    public async Task ProcessExpiredAsync(string sessionToken) => await HandleExpiryIfNeededAsync(sessionToken);

    private async Task<bool> HandleExpiryIfNeededAsync(string sessionToken)
    {
        var session = await _db.FormSessions.IgnoreQueryFilters().FirstOrDefaultAsync(s => s.SessionToken == sessionToken);
        if (session == null) return false;
        _tenant.CompanyId = session.CompanyId;
        if (session.Status != SessionStatus.InProgress || session.ExpiresAt == null || session.ExpiresAt > DateTime.UtcNow) return false;

        var version = await LoadVersionGraphAsync(session.FormVersionId);
        if (version.AutoSubmitOnTimeout)
        {
            await EvaluateAndSubmitAsync(session, version, expired: true);
        }
        else
        {
            session.Status = SessionStatus.Expired;
            session.SubmittedAt = null;
            session.LastActivityAt = DateTime.UtcNow;
            session.DurationSeconds = (int)Math.Max(0, (DateTime.UtcNow - session.StartedAt).TotalSeconds);
            _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.TimerExpired));
            await _db.SaveChangesAsync();
        }
        await _realtime.NotifyLiveStatsChangedAsync(session.CompanyId);
        return true;
    }

    private async Task EvaluateAndSubmitAsync(FormSession session, FormVersion version, bool expired)
    {
        var now = DateTime.UtcNow;
        var formType = await _db.Forms.IgnoreQueryFilters().AsNoTracking().Where(f => f.Id == session.FormId).Select(f => (FormType?)f.Type).FirstOrDefaultAsync();
        var isQuiz = formType == FormType.Quiz;
        var answers = await _db.SessionAnswers.Where(a => a.SessionId == session.Id).ToListAsync();
        var choices = await _db.AnswerChoices.Where(c => c.SessionId == session.Id).ToListAsync();
        var answerInputs = answers.Select(a => ToAnswerInput(a, choices.Where(c => c.SessionAnswerId == a.Id).Select(c => c.QuestionOptionId).ToArray())).ToList();

        if (isQuiz)
        {
            var result = QuizEvaluator.Evaluate(version, version.Questions, answerInputs);
            foreach (var item in result.Items)
            {
                var sa = answers.FirstOrDefault(a => a.FormQuestionId == item.FormQuestionId);
                if (sa == null) continue;
                sa.Score = item.Score;
                sa.MaxScore = item.MaxScore;
                sa.IsCorrect = item.IsCorrect;
            }
            await _db.SaveChangesAsync();

            var catNames = version.Questions.SelectMany(q => q.QuestionVersion!.Categories.Where(c => c.Category != null).Select(c => (c.CategoryId, c.Category!.Name)))
                .GroupBy(x => x.CategoryId).ToDictionary(g => g.Key, g => g.First().Name);
            var catScores = result.CategoryPercentages.ToDictionary(kv => catNames.GetValueOrDefault(Guid.Parse(kv.Key), kv.Key), kv => kv.Value);
            var existing = await _db.QuizResults.FirstOrDefaultAsync(q => q.SessionId == session.Id);
            if (existing == null)
            {
                existing = new QuizResult { CompanyId = session.CompanyId, SessionId = session.Id, FormVersionId = version.Id };
                _db.QuizResults.Add(existing);
            }
            existing.TotalScore = result.TotalScore; existing.MaxScore = result.MaxScore; existing.Percentage = result.Percentage;
            existing.CorrectCount = result.CorrectCount; existing.IncorrectCount = result.IncorrectCount; existing.UnansweredCount = result.UnansweredCount;
            existing.IsPassed = result.IsPassed; existing.PerformanceLevelName = result.PerformanceLevelName; existing.PerformanceLevelOrder = result.PerformanceLevelOrder;
            existing.CategoryScoresJson = JsonSerializer.Serialize(catScores);
            existing.DifficultyScoresJson = JsonSerializer.Serialize(result.DifficultyPercentages);
            existing.RequiresManualReview = result.RequiresManualReview;
            existing.EvaluatedAt = now;

            session.TotalScore = result.TotalScore; session.MaxScore = result.MaxScore; session.Percentage = result.Percentage; session.IsPassed = result.IsPassed;
        }
        else
        {
            // Survey: no grading. Only aggregate statistics.
            var answered = answers.Where(a => a.IsAnswered).ToList();
            int positive = 0, neutral = 0, negative = 0, numericCount = 0;
            decimal numericSum = 0;
            foreach (var fq in version.Questions)
            {
                var qv = fq.QuestionVersion!;
                var sa = answered.FirstOrDefault(a => a.FormQuestionId == fq.Id);
                if (sa == null) continue;
                if (qv.Options.Count > 0 && qv.Type is QuestionType.SingleChoice or QuestionType.MultipleChoice or QuestionType.Dropdown or QuestionType.TrueFalse or QuestionType.YesNo or QuestionType.RatingScale)
                {
                    var selectedIds = choices.Where(c => c.SessionAnswerId == sa.Id).Select(c => c.QuestionOptionId).ToList();
                    var sents = qv.Options.Where(o => selectedIds.Contains(o.Id)).Select(o => o.Sentiment ?? Sentiment.Neutral).ToList();
                    positive += sents.Count(s => s == Sentiment.Positive);
                    negative += sents.Count(s => s == Sentiment.Negative);
                    neutral += sents.Count(s => s == Sentiment.Neutral);
                }
                else if (sa.NumericValue != null && qv.Type is QuestionType.LinearScale or QuestionType.Numeric or QuestionType.RatingScale)
                {
                    numericCount++;
                    numericSum += sa.NumericValue.Value;
                    var min = qv.ScaleMin ?? 1m; var max = qv.ScaleMax ?? 5m;
                    var ratio = max > min ? (double)((sa.NumericValue.Value - min) / (max - min)) : 0;
                    if (ratio <= 0.4) negative++; else if (ratio >= 0.7) positive++; else neutral++;
                }
                else if (sa.AnswerText != null)
                {
                    neutral++;
                }
            }
            var survey = await _db.SurveyResults.FirstOrDefaultAsync(s => s.SessionId == session.Id);
            if (survey == null)
            {
                survey = new SurveyResult { CompanyId = session.CompanyId, SessionId = session.Id, FormVersionId = version.Id };
                _db.SurveyResults.Add(survey);
            }
            survey.TotalAnswers = answered.Count;
            survey.NumericAnswerCount = numericCount;
            survey.AverageNumeric = numericCount > 0 ? Math.Round(numericSum / numericCount, 2) : null;
            survey.PositiveCount = positive; survey.NeutralCount = neutral; survey.NegativeCount = negative;
            survey.EvaluatedAt = now;
        }

        session.AnsweredQuestions = answers.Count(a => a.IsAnswered);
        session.CompletionPercent = session.TotalQuestions > 0 ? Math.Round((decimal)session.AnsweredQuestions / session.TotalQuestions * 100, 2) : 100;
        session.Status = SessionStatus.Submitted;
        session.SubmittedAt = expired && session.ExpiresAt != null ? session.ExpiresAt : now;
        session.LastActivityAt = now;
        session.DurationSeconds = (int)Math.Max(0, (session.SubmittedAt.Value - session.StartedAt).TotalSeconds);

        if (expired) _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.TimerExpired));
        _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.FormSubmitted, data: new { expired, autoSubmitted = true }));
        _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.SessionCompleted));
        await _db.SaveChangesAsync();

        var formTitle = await _db.Forms.IgnoreQueryFilters().AsNoTracking().Where(f => f.Id == session.FormId).Select(f => f.Title).FirstOrDefaultAsync() ?? "";
        await _realtime.NotifySessionActivityAsync(session.CompanyId, new LiveActivityDto(session.Id, formTitle,
            session.AnonymousId != null ? "مشارك مجهول" : "مشارك", session.ParticipantId == null, null, expired ? SessionEventTypes.TimerExpired : SessionEventTypes.FormSubmitted, null, now));
    }

    private static AnswerInput ToAnswerInput(SessionAnswer a, Guid[] selected) => new()
    {
        FormQuestionId = a.FormQuestionId, IsAnswered = a.IsAnswered, SelectedOptionIds = selected, Text = a.AnswerText,
        NumericValue = a.NumericValue, BoolValue = a.BoolValue, DateValue = a.DateValue, JsonValue = a.JsonValue
    };

    // ─────────────────────── Answer saving with revisions ───────────────────────
    public async Task<SaveAnswerResponse> SaveAnswerAsync(string sessionToken, Guid formQuestionId, SaveAnswerRequest req)
    {
        var (session, _, version) = await LoadSessionAsync(sessionToken, tracking: true);
        var now = DateTime.UtcNow;

        if (session.Status == SessionStatus.InProgress && session.ExpiresAt != null && session.ExpiresAt <= now)
        {
            await HandleExpiryIfNeededAsync(sessionToken);
            throw new AppException("انتهى الوقت المخصص للنموذج", 409);
        }
        if (session.Status is SessionStatus.Expired or SessionStatus.Abandoned)
            throw new AppException("انتهت هذه الجلسة ولا يمكن تعديل الإجابات", 409);
        if (session.Status == SessionStatus.Submitted && !version.AllowEditAfterSubmit)
            throw new AppException("تم إرسال الإجابات بالفعل", 409);

        var fq = version.Questions.FirstOrDefault(q => q.Id == formQuestionId && q.FormVersionId == session.FormVersionId)
                 ?? throw AppException.BadRequest("السؤال لا يخص هذه الجلسة");
        var qv = fq.QuestionVersion!;
        var optionIds = qv.Options.Select(o => o.Id).ToHashSet();

        Guid[] selected = (req.SelectedOptionIds ?? Array.Empty<Guid>()).Where(optionIds.Contains).Distinct().ToArray();
        if (QuizEvaluator.IsSingleSelectOption(qv.Type)) selected = selected.Take(1).ToArray();
        var exclusive = qv.Options.Where(o => o.IsExclusive && selected.Contains(o.Id)).Select(o => o.Id).ToArray();
        if (exclusive.Length > 0) selected = exclusive.Take(1).ToArray();

        string? answerText = null, jsonValue = null;
        decimal? numericValue = null;
        DateTime? dateValue = null;
        var isAnswered = false;
        var display = "";

        switch (qv.Type)
        {
            case QuestionType.SingleChoice:
            case QuestionType.MultipleChoice:
            case QuestionType.Dropdown:
            case QuestionType.RatingScale:
            case QuestionType.TrueFalse:
            case QuestionType.YesNo:
                isAnswered = selected.Length > 0;
                jsonValue = isAnswered ? JsonSerializer.Serialize(selected) : null;
                var chosen = qv.Options.Where(o => selected.Contains(o.Id)).OrderBy(o => o.Order).ToList();
                display = string.Join("، ", chosen.Select(o => o.Text));
                break;

            case QuestionType.Numeric:
            case QuestionType.LinearScale:
                if (req.NumericValue != null)
                {
                    var min = qv.ScaleMin ?? decimal.MinValue; var max = qv.ScaleMax ?? decimal.MaxValue;
                    if (qv.Type == QuestionType.LinearScale && (req.NumericValue < min || req.NumericValue > max))
                    {
                        await LogValidationErrorAsync(session, formQuestionId, "القيمة خارج نطاق المقياس");
                        throw AppException.BadRequest($"القيمة يجب أن تكون بين {min} و {max}");
                    }
                    numericValue = req.NumericValue;
                    isAnswered = true;
                    display = req.NumericValue.Value.ToString("0.####");
                }
                break;

            case QuestionType.ShortText:
            case QuestionType.LongText:
                answerText = string.IsNullOrWhiteSpace(req.Text) ? null : req.Text.Trim();
                if (answerText != null)
                {
                    if (answerText.Length > 5000) throw AppException.BadRequest("النص طويل جدًا");
                    ValidateTextRules(qv.ValidationJson, answerText);
                    isAnswered = true;
                    display = answerText;
                }
                break;

            case QuestionType.Date:
            case QuestionType.Time:
                answerText = string.IsNullOrWhiteSpace(req.Text) ? null : req.Text.Trim();
                if (answerText != null)
                {
                    if (qv.Type == QuestionType.Date && !DateTime.TryParse(answerText, out _)) throw AppException.BadRequest("تاريخ غير صالح");
                    if (qv.Type == QuestionType.Time && !TimeSpan.TryParse(answerText, out _)) throw AppException.BadRequest("وقت غير صالح");
                    isAnswered = true;
                    display = answerText;
                }
                break;

            case QuestionType.Ranking:
                var order = QuizEvaluator.ParseGuidArray(req.JsonValue).Where(optionIds.Contains).Distinct().ToArray();
                if (order.Length > 0 && order.Length != qv.Options.Count) throw AppException.BadRequest("يجب ترتيب جميع العناصر");
                jsonValue = order.Length > 0 ? JsonSerializer.Serialize(order) : null;
                isAnswered = order.Length > 0;
                display = string.Join(" → ", order.Select(id => qv.Options.First(o => o.Id == id).Text));
                break;

            case QuestionType.Matrix:
            case QuestionType.MultiStatement:
                var map = QuizEvaluator.ParseRowAnswers(req.JsonValue)
                    .Where(kv => qv.MatrixRows.Any(r => r.Id == kv.Key) && optionIds.Contains(kv.Value))
                    .ToDictionary(kv => kv.Key, kv => kv.Value);
                jsonValue = map.Count > 0 ? JsonSerializer.Serialize(map) : null;
                isAnswered = map.Count > 0;
                display = string.Join("، ", map.Select(kv => $"{qv.MatrixRows.First(r => r.Id == kv.Key).Label}: {qv.Options.First(o => o.Id == kv.Value).Text}"));
                // Save the chosen options in AnswerChoices as well so aggregate analytics and sentiment work.
                selected = map.Values.Distinct().ToArray();
                break;

            case QuestionType.FileUpload:
                jsonValue = string.IsNullOrWhiteSpace(req.JsonValue) ? null : req.JsonValue;
                if (jsonValue is { Length: > 2000 }) throw AppException.BadRequest("بيانات الملف غير صالحة");
                isAnswered = jsonValue != null;
                display = "ملف مرفوع";
                break;
        }

        // Refine display for option types
        if (selected.Length > 0 && display.Length == 0) display = string.Join("، ", qv.Options.Where(o => selected.Contains(o.Id)).Select(o => o.Text));

        var allAnswers = await _db.SessionAnswers.Where(a => a.SessionId == session.Id).ToListAsync();
        var answer = allAnswers.FirstOrDefault(a => a.FormQuestionId == formQuestionId);
        var firstTime = answer == null;
        if (answer == null)
        {
            answer = new SessionAnswer
            {
                CompanyId = session.CompanyId, SessionId = session.Id, FormQuestionId = formQuestionId, QuestionVersionId = qv.Id,
                FirstAnsweredAt = now, CurrentVersionNumber = 0
            };
            _db.SessionAnswers.Add(answer);
            allAnswers.Add(answer);
        }

        var eventType = !isAnswered ? AnswerEventType.Cleared : answer.IsAnswered ? AnswerEventType.Modified : AnswerEventType.Answered;
        var previous = answer.IsAnswered;

        answer.AnswerText = answerText;
        answer.NumericValue = numericValue;
        answer.BoolValue = req.BoolValue;
        answer.DateValue = dateValue;
        answer.JsonValue = jsonValue;
        answer.IsAnswered = isAnswered;
        answer.LastAnsweredAt = now;
        answer.CurrentVersionNumber += 1;

        // Time spent on this question: since its first display event (fallback: first answer time).
        var firstDisplay = await _db.SessionEvents.AsNoTracking()
            .Where(e => e.SessionId == session.Id && e.FormQuestionId == formQuestionId && e.Type == SessionEventTypes.QuestionDisplayed)
            .OrderBy(e => e.OccurredAt).Select(e => (DateTime?)e.OccurredAt).FirstOrDefaultAsync();
        var started = firstDisplay ?? (firstTime ? now : answer.FirstAnsweredAt);
        answer.AnswerDurationSeconds = (int)Math.Max(0, (now - started).TotalSeconds);

        _db.AnswerVersions.Add(new AnswerVersion
        {
            CompanyId = session.CompanyId, SessionAnswerId = answer.Id, SessionId = session.Id, FormQuestionId = formQuestionId,
            VersionNumber = answer.CurrentVersionNumber, EventType = eventType, AnswerText = answerText, NumericValue = numericValue,
            BoolValue = req.BoolValue, DateValue = dateValue, JsonValue = jsonValue,
            SelectedOptionIdsJson = selected.Length > 0 ? JsonSerializer.Serialize(selected) : null,
            DisplayValue = isAnswered ? display : null, CreatedAt = now
        });

        // Current choices (aggregation helper). History stays in AnswerVersion.
        var existingChoices = await _db.AnswerChoices.Where(c => c.SessionAnswerId == answer.Id).ToListAsync();
        _db.AnswerChoices.RemoveRange(existingChoices.Where(c => !selected.Contains(c.QuestionOptionId)));
        foreach (var optId in selected.Where(id => existingChoices.All(c => c.QuestionOptionId != id)))
            _db.AnswerChoices.Add(new AnswerChoice { CompanyId = session.CompanyId, SessionAnswerId = answer.Id, SessionId = session.Id, FormQuestionId = formQuestionId, QuestionOptionId = optId });

        var evType = eventType switch
        {
            AnswerEventType.Answered => SessionEventTypes.QuestionAnswered,
            AnswerEventType.Modified => SessionEventTypes.AnswerModified,
            _ => SessionEventTypes.AnswerCleared
        };
        _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, evType, formQuestionId, new
        {
            version = answer.CurrentVersionNumber, previousVersion = answer.CurrentVersionNumber - 1, previousAnswerRetained = previous || firstTime,
            optionIds = selected, display
        }));

        session.AnsweredQuestions = allAnswers.Count(a => a.IsAnswered);
        session.CompletionPercent = session.TotalQuestions > 0 ? Math.Round((decimal)session.AnsweredQuestions / session.TotalQuestions * 100, 2) : 100;
        session.LastActivityAt = now;
        await _db.SaveChangesAsync();

        var formTitle = await _db.Forms.IgnoreQueryFilters().AsNoTracking().Where(f => f.Id == session.FormId).Select(f => f.Title).FirstOrDefaultAsync() ?? "";
        var participantName = session.ParticipantId != null
            ? await _db.Participants.IgnoreQueryFilters().AsNoTracking().Where(p => p.Id == session.ParticipantId).Select(p => p.FullName).FirstOrDefaultAsync()
            : null;
        await NotifyAsync(session.CompanyId, formTitle, session, evType, fq.TitleOverride ?? qv.Title, participantName ?? "مشارك مجهول", session.ParticipantId == null, null);

        int? remaining = session.Status == SessionStatus.InProgress && session.ExpiresAt != null
            ? Math.Max(0, (int)Math.Ceiling((session.ExpiresAt.Value - DateTime.UtcNow).TotalSeconds)) : null;
        return new SaveAnswerResponse(true, remaining, session.ExpiresAt);
    }

    private static void ValidateTextRules(string? validationJson, string text)
    {
        if (string.IsNullOrWhiteSpace(validationJson)) return;
        try
        {
            using var doc = JsonDocument.Parse(validationJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("minLength", out var min) && min.ValueKind == JsonValueKind.Number && text.Length < min.GetInt32())
                throw AppException.BadRequest($"النص يجب أن يكون {min.GetInt32()} حرفًا على الأقل");
            if (root.TryGetProperty("maxLength", out var max) && max.ValueKind == JsonValueKind.Number && text.Length > max.GetInt32())
                throw AppException.BadRequest($"النص يجب أن يكون {max.GetInt32()} حرفًا على الأكثر");
            if (root.TryGetProperty("pattern", out var pattern) && pattern.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(pattern.GetString()))
            {
                if (!System.Text.RegularExpressions.Regex.IsMatch(text, pattern.GetString()!, System.Text.RegularExpressions.RegexOptions.None, TimeSpan.FromMilliseconds(100)))
                    throw AppException.BadRequest("صيغة النص غير صحيحة");
            }
        }
        catch (JsonException) { }
    }

    private async Task LogValidationErrorAsync(FormSession session, Guid? fqId, string message)
    {
        _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.ValidationError, fqId, new { message }));
        await _db.SaveChangesAsync();
    }

    // ─────────────────────── Client events ───────────────────────
    public async Task LogEventsAsync(string sessionToken, BatchEventsRequest req)
    {
        var (session, form, version) = await LoadSessionAsync(sessionToken, tracking: true);
        if (session.Status != SessionStatus.InProgress) return;
        var validQuestionIds = version.Questions.Select(q => q.Id).ToHashSet();
        var now = DateTime.UtcNow;
        var list = new List<SessionEvent>();
        foreach (var e in (req.Events ?? Array.Empty<BatchEventItem>()).Take(100))
        {
            if (string.IsNullOrWhiteSpace(e.Type) || !ClientEventWhitelist.Contains(e.Type)) continue;
            var fqId = e.FormQuestionId != null && validQuestionIds.Contains(e.FormQuestionId.Value) ? e.FormQuestionId : null;
            list.Add(new SessionEvent
            {
                CompanyId = session.CompanyId, SessionId = session.Id, FormQuestionId = fqId, Type = e.Type,
                DataJson = e.DataJson is { Length: > 2000 } ? e.DataJson[..2000] : e.DataJson, OccurredAt = now
            });
        }
        if (list.Count == 0) return;
        _db.SessionEvents.AddRange(list);
        session.LastActivityAt = now;
        await _db.SaveChangesAsync();

        var notify = list.FirstOrDefault(x => x.Type is SessionEventTypes.QuestionDisplayed or SessionEventTypes.FileUploaded or SessionEventTypes.NavigatedNext);
        if (notify != null)
        {
            var title = version.Questions.FirstOrDefault(q => q.Id == notify.FormQuestionId)?.QuestionVersion?.Title;
            var participantName = session.ParticipantId != null
                ? await _db.Participants.IgnoreQueryFilters().AsNoTracking().Where(p => p.Id == session.ParticipantId).Select(p => p.FullName).FirstOrDefaultAsync()
                : null;
            await NotifyAsync(session.CompanyId, version.Title, session, notify.Type, title, participantName ?? "مشارك مجهول", session.ParticipantId == null, null);
        }
    }

    public async Task<HeartbeatResponse> HeartbeatAsync(string sessionToken)
    {
        var (session, _, version) = await LoadSessionAsync(sessionToken, tracking: true);
        var now = DateTime.UtcNow;
        if (session.Status == SessionStatus.InProgress && session.ExpiresAt != null && session.ExpiresAt <= now)
        {
            await HandleExpiryIfNeededAsync(sessionToken);
            return new HeartbeatResponse(session.Status == SessionStatus.Submitted ? "Submitted" : "Expired", 0, true);
        }
        if (session.Status == SessionStatus.InProgress)
        {
            session.LastActivityAt = now;
            await _db.SaveChangesAsync();
        }
        int? remaining = session.Status == SessionStatus.InProgress && session.ExpiresAt != null
            ? Math.Max(0, (int)Math.Ceiling((session.ExpiresAt.Value - now).TotalSeconds)) : null;
        return new HeartbeatResponse(session.Status.ToString(), remaining, false);
    }

    // ─────────────────────── Submit ───────────────────────
    public async Task<PublicSessionStateDto> SubmitAsync(string sessionToken)
    {
        var (session, form, version) = await LoadSessionAsync(sessionToken, tracking: true);
        var now = DateTime.UtcNow;
        if (session.Status == SessionStatus.Submitted && !version.AllowEditAfterSubmit)
            return await GetSessionStateAsync(sessionToken);

        var expired = session.ExpiresAt != null && session.ExpiresAt <= now;
        if (session.Status == SessionStatus.InProgress && expired && !version.AutoSubmitOnTimeout)
        {
            await HandleExpiryIfNeededAsync(sessionToken);
            throw new AppException("انتهى الوقت المخصص للنموذج", 409);
        }
        if (session.Status is SessionStatus.Expired or SessionStatus.Abandoned)
            throw new AppException("لا يمكن إرسال هذه الجلسة", 409);

        if (!expired && !version.AllowUnanswered)
        {
            var answers = await _db.SessionAnswers.AsNoTracking().Include(a => a.Choices).Where(a => a.SessionId == session.Id).ToListAsync();
            var answerMap = answers.ToDictionary(a => a.FormQuestionId);
            var fqMap = version.Questions.ToDictionary(q => q.Id);
            var missing = new List<string>();
            foreach (var fq in version.Questions.OrderBy(q => q.Order))
            {
                if (!IsQuestionVisible(fq, fqMap, answerMap)) continue;
                if (!fq.IsRequired) continue;
                if (!answerMap.TryGetValue(fq.Id, out var a) || !a.IsAnswered)
                    missing.Add(fq.TitleOverride ?? fq.QuestionVersion!.Title);
            }
            if (missing.Count > 0)
            {
                _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.ValidationError, data: new { missing }));
                await _db.SaveChangesAsync();
                throw AppException.BadRequest("أجب عن جميع الأسئلة المطلوبة: " + string.Join("، ", missing.Take(5)));
            }
        }

        await EvaluateAndSubmitAsync(session, version, expired: expired);
        return await GetSessionStateAsync(sessionToken);
    }

    /// <summary>Server-side mirror of conditional visibility (also sent to the client).</summary>
    public static bool IsQuestionVisible(FormQuestion fq, IReadOnlyDictionary<Guid, FormQuestion> all, IReadOnlyDictionary<Guid, SessionAnswer> answers)
    {
        if (fq.Conditions.Count == 0) return true;
        var showConds = fq.Conditions.Where(c => !c.HideWhenMatched).ToList();
        foreach (var c in fq.Conditions)
        {
            if (!all.TryGetValue(c.DependsOnFormQuestionId, out var dep)) continue;
            answers.TryGetValue(dep.Id, out var ans);
            var matched = ConditionMatches(c, ans);
            if (matched && c.HideWhenMatched) return false;
            if (showConds.Count == 0 && matched) return false;
        }
        if (showConds.Count > 0)
        {
            var any = showConds.Any(c => all.TryGetValue(c.DependsOnFormQuestionId, out var dep) && answers.TryGetValue(dep.Id, out var ans) && ConditionMatches(c, ans));
            if (!any) return false;
        }
        return true;
    }

    private static bool ConditionMatches(FormQuestionCondition c, SessionAnswer? ans)
    {
        var isAnswered = ans?.IsAnswered == true;
        switch (c.Operator)
        {
            case ConditionOperator.IsAnswered: return isAnswered;
            case ConditionOperator.IsNotAnswered: return !isAnswered;
        }
        if (!isAnswered || ans == null) return false;
        var expected = c.Value ?? "";
        switch (c.Operator)
        {
            case ConditionOperator.Equals: return EqualsMatch(ans, expected);
            case ConditionOperator.NotEquals: return !EqualsMatch(ans, expected);
            case ConditionOperator.Contains: return (ans.AnswerText ?? "").Contains(expected, StringComparison.OrdinalIgnoreCase) || (ans.JsonValue ?? "").Contains(expected, StringComparison.OrdinalIgnoreCase);
            case ConditionOperator.GreaterThan: return ans.NumericValue != null && decimal.TryParse(expected, out var gt) && ans.NumericValue > gt;
            case ConditionOperator.LessThan: return ans.NumericValue != null && decimal.TryParse(expected, out var lt) && ans.NumericValue < lt;
            default: return false;
        }
    }

    private static bool EqualsMatch(SessionAnswer ans, string expected)
    {
        if (ans.NumericValue != null && decimal.TryParse(expected, out var n)) return ans.NumericValue == n;
        if (!string.IsNullOrEmpty(ans.AnswerText)) return string.Equals(ans.AnswerText.Trim(), expected.Trim(), StringComparison.OrdinalIgnoreCase);
        return string.Equals(ans.JsonValue, expected, StringComparison.OrdinalIgnoreCase) || (ans.JsonValue ?? "").Contains(expected, StringComparison.OrdinalIgnoreCase);
    }

    // ─────────────────────── File uploads in answers ───────────────────────
    public async Task<object> UploadAnswerFileAsync(string sessionToken, Stream stream, string fileName, string? contentType)
    {
        var (session, form, version) = await LoadSessionAsync(sessionToken, tracking: true);
        if (session.Status != SessionStatus.InProgress) throw new AppException("لا يمكن رفع ملفات في جلسة منتهية", 409);
        var file = await _files.SaveAsync(session.CompanyId, stream, fileName, contentType, "answer-upload", false, null);
        _db.SessionEvents.Add(NewEvent(session.CompanyId, session.Id, SessionEventTypes.FileUploaded, data: new { fileId = file.Id, name = file.OriginalName, size = file.SizeBytes }));
        session.LastActivityAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return new { fileId = file.Id, name = file.OriginalName, size = file.SizeBytes };
    }

    // ─────────────────────── Helpers ───────────────────────
    private static SessionEvent NewEvent(Guid companyId, Guid sessionId, string type, Guid? fqId = null, object? data = null) => new()
    {
        CompanyId = companyId, SessionId = sessionId, Type = type, FormQuestionId = fqId,
        DataJson = data == null ? null : JsonSerializer.Serialize(data), OccurredAt = DateTime.UtcNow
    };

    private async Task NotifyAsync(Guid companyId, string formTitle, FormSession session, string eventType, string? questionTitle, string participantLabel, bool isAnonymous, string? departmentName)
    {
        await _realtime.NotifySessionActivityAsync(companyId, new LiveActivityDto(session.Id, formTitle, participantLabel, isAnonymous, departmentName, eventType, questionTitle, DateTime.UtcNow));
        await _realtime.NotifyLiveStatsChangedAsync(companyId);
    }
}
