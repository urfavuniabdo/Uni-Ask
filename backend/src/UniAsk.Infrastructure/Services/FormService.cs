using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Application.Evaluation;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public static class TokenGenerator
{
    public static string NewToken(int bytes = 24)
    {
        var data = RandomNumberGenerator.GetBytes(bytes);
        return Convert.ToBase64String(data).Replace("+", "-").Replace("/", "_").TrimEnd('=');
    }
}

public class FormService
{
    private readonly UniAskDbContext _db;
    private readonly IAuditService _audit;
    private readonly QuestionBankService _questions;
    private readonly IConfiguration _config;
    private readonly FormShareService _share;

    public FormService(UniAskDbContext db, IAuditService audit, QuestionBankService questions, IConfiguration config, FormShareService share)
    {
        _db = db;
        _audit = audit;
        _questions = questions;
        _config = config;
        _share = share;
    }

    public string PublicBaseUrl => (_config["App:PublicBaseUrl"] ?? "http://localhost:5173").TrimEnd('/');

    // ───────────────────────── Listing ─────────────────────────
    public async Task<FormListResult> ListAsync(string? search, string? type, string? status, int? page, int? pageSize)
    {
        var (p, size) = Paging.Normalize(page, pageSize, 12);
        var q = _db.Forms.AsNoTracking().Include(f => f.Versions).AsQueryable();
        if (!string.IsNullOrWhiteSpace(search)) { var s = search.Trim(); q = q.Where(f => f.Title.Contains(s) || (f.Description != null && f.Description.Contains(s))); }
        if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<FormType>(type, true, out var ft)) q = q.Where(f => f.Type == ft);
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<FormStatus>(status, true, out var fs)) q = q.Where(f => f.Status == fs);

        var total = await q.CountAsync();
        var forms = await q.OrderByDescending(f => f.UpdatedAt ?? f.CreatedAt).Skip((p - 1) * size).Take(size).ToListAsync();
        var ids = forms.Select(f => f.Id).ToList();
        var stats = await _db.FormSessions.AsNoTracking().Where(s => ids.Contains(s.FormId))
            .GroupBy(s => s.FormId).Select(g => new
            {
                g.Key,
                Started = g.Count(),
                Completed = g.Count(x => x.Status == SessionStatus.Submitted),
                InProgress = g.Count(x => x.Status == SessionStatus.InProgress)
            }).ToListAsync();

        var items = forms.Select(f =>
        {
            var versions = f.Versions.OrderBy(v => v.VersionNumber).ToList();
            var working = versions.LastOrDefault();
            var current = f.CurrentVersionId == null ? null : versions.FirstOrDefault(v => v.Id == f.CurrentVersionId);
            var st = stats.FirstOrDefault(x => x.Key == f.Id);
            return new FormListItemDto(f.Id, f.Title, f.Description, f.Type.ToString(), f.Status.ToString(), f.PublicToken, f.TokenEnabled, f.TokenExpiresAt,
                f.MaxResponses, f.AllowMultipleAttempts, st?.Completed ?? 0, st?.Started ?? 0, st?.InProgress ?? 0,
                current?.StartAt ?? working?.StartAt, current?.EndAt ?? working?.EndAt, f.PublishedAt, current?.VersionNumber, working?.VersionNumber ?? 1,
                f.CreatedAt, f.UpdatedAt, current == null || (working != null && working.Id != current.Id));
        }).ToArray();
        return new FormListResult(items, total, p, size);
    }

    // ───────────────────────── Builder read ─────────────────────────
    private async Task<FormVersion> LoadWorkingVersionAsync(Guid formId)
    {
        var versionId = await _db.FormVersions.Where(v => v.FormId == formId).OrderByDescending(v => v.VersionNumber).Select(v => (Guid?)v.Id).FirstOrDefaultAsync()
                        ?? throw AppException.NotFound("لا يوجد إصدار للنموذج");
        return await LoadVersionGraphAsync(versionId);
    }

    private Task<FormVersion> LoadVersionGraphAsync(Guid versionId) =>
        _db.FormVersions.AsNoTracking()
            .Include(v => v.Sections)
            .Include(v => v.ParticipantFields)
            .Include(v => v.PerformanceLevels)
            .Include(v => v.Questions).ThenInclude(q => q.Conditions)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Options)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.MatrixRows)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.Categories).ThenInclude(c => c.Category)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion!).ThenInclude(qv => qv.QuestionTags).ThenInclude(t => t.Tag)
            .FirstAsync(v => v.Id == versionId);

    public async Task<FormBuilderDto> GetBuilderAsync(Guid id)
    {
        var form = await _db.Forms.AsNoTracking().Include(f => f.Versions).FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        var working = await LoadWorkingVersionAsync(id);
        return MapBuilder(form, working);
    }

    private FormBuilderDto MapBuilder(Form form, FormVersion v)
    {
        var sections = v.Sections.OrderBy(s => s.Order).Select(s => new FormSectionDto(s.Id, s.Title, s.Description, s.Instructions, s.Order)).ToArray();
        var questions = v.Questions.OrderBy(q => q.Order).Select(fq =>
        {
            var qv = fq.QuestionVersion!;
            return new FormQuestionDto(
                fq.Id, fq.SectionId, qv.Id, qv.QuestionId, fq.Order, fq.IsRequired, fq.ScoreOverride, fq.PartialScoring, fq.NegativePerWrong,
                fq.TimeLimitSeconds, fq.ShuffleOptions, fq.TitleOverride,
                qv.Title, qv.Description, qv.Instructions, qv.ImageUrl, qv.AttachmentUrl, qv.Type.ToString(), qv.Difficulty.ToString(), qv.ExpectedSeconds,
                qv.PrimaryCategoryId, qv.Categories.Where(c => !c.IsPrimary).Select(c => c.CategoryId).ToArray(),
                qv.QuestionTags.Where(t => t.Tag != null).Select(t => t.Tag!.Name).ToArray(),
                qv.Options.OrderBy(o => o.Order).Select(o => new OptionDto(o.Id, o.Text, o.Description, o.ImageUrl, o.Order, o.Score, o.IsCorrect, o.IsExclusive, o.Sentiment?.ToString())).ToArray(),
                qv.MatrixRows.OrderBy(r => r.Order).Select(r => new MatrixRowDto(r.Id, r.Label, r.Description, r.Order, r.CorrectOptionId)).ToArray(),
                qv.NumericAnswer, qv.NumericTolerance, QuizEvaluator.ParseStringArray(qv.AcceptedAnswersJson), qv.ScaleMin, qv.ScaleMax, qv.ScaleMinLabel, qv.ScaleMaxLabel,
                qv.RandomizeOptions, qv.ValidationJson,
                fq.Conditions.Select(c => new FormQuestionConditionDto(c.Id, c.DependsOnFormQuestionId, c.Operator.ToString(), c.Value, c.HideWhenMatched)).ToArray());
        }).ToArray();

        return new FormBuilderDto(form.Id, form.Title, form.Description, form.Type.ToString(), form.Status.ToString(), form.PublicToken, form.TokenEnabled,
            form.TokenExpiresAt, form.MaxResponses, form.AllowMultipleAttempts, form.CurrentVersionId, v.Id, v.VersionNumber, form.PublishedAt, form.CreatedAt,
            v.CoverImageUrl, v.LogoUrl, v.Theme, v.PrimaryColor, v.SecondaryColor, v.BackgroundStyle, v.FontFamily,
            v.WelcomeTitle, v.WelcomeMessage, v.CompletionTitle, v.CompletionMessage, v.ThankYouMessage, v.StartAt, v.EndAt,
            v.TotalTimeLimitMinutes, v.PerQuestionTimeLimitSeconds, v.ShowCountdown, v.AllowBackwardNavigation, v.AllowReview, v.AllowUnanswered,
            v.AutoSubmitOnTimeout, v.AllowResume, v.MaxAttempts, v.AllowAnswerEditing, v.RandomizeQuestions, v.RandomizeOptions, v.OneQuestionPerPage,
            v.ShowProgress, v.ShowQuestionNumbers, v.ShowResultsImmediately, v.ShowCorrectAnswers, v.ShowExplanations, v.AllowAnonymous, v.AllowEditAfterSubmit,
            v.PassingPercentage, v.AllowPartialScoring, v.NegativePerWrong,
            sections, questions,
            v.ParticipantFields.OrderBy(f => f.Order).Select(f => new FormParticipantFieldDto(f.Id, f.FieldKey, f.Label, f.Mode.ToString(), f.IsCustom, f.Order)).ToArray(),
            v.PerformanceLevels.OrderBy(l => l.Order).Select(l => new PerformanceLevelDto(l.Name, l.MinPercentage, l.MaxPercentage, l.Color, l.Order)).ToArray());
    }

    // ───────────────────────── Create ─────────────────────────
    public async Task<FormBuilderDto> CreateAsync(string title, string type, string? description)
    {
        if (!Enum.TryParse<FormType>(type, true, out var formType)) throw AppException.BadRequest("نوع النموذج غير صالح");
        title = (title ?? "").Trim();
        if (title.Length < 2) throw AppException.BadRequest("عنوان النموذج مطلوب");
        var company = await _db.Companies.IgnoreQueryFilters().AsNoTracking().FirstOrDefaultAsync(c => c.Id == _db.TenantId);
        var form = new Form { CompanyId = _db.TenantId, Title = title, Description = description, Type = formType, Status = FormStatus.Draft, PublicToken = TokenGenerator.NewToken(), StatsToken = TokenGenerator.NewToken(18), AllowMultipleAttempts = false };
        var version = NewDefaultVersion(form, 1, company);
        form.Versions.Add(version);
        _db.Forms.Add(form);
        await _db.SaveChangesAsync();
        // Create the stats link token and the dedicated viewer account (stats + responses of this form only).
        await _share.EnsureAsync(form);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.Created", "Form", form.Id.ToString(), $"إنشاء نموذج {(formType == FormType.Quiz ? "اختبار" : "استبيان")}: {title}");
        return await GetBuilderAsync(form.Id);
    }

    private static FormVersion NewDefaultVersion(Form form, int number, Company? company)
    {
        var v = new FormVersion
        {
            CompanyId = form.CompanyId, FormId = form.Id, VersionNumber = number, Title = form.Title, Description = form.Description,
            PrimaryColor = company?.PrimaryColor ?? "#2563eb", SecondaryColor = company?.SecondaryColor ?? "#f97316",
            AllowAnonymous = form.Type == FormType.Survey, OneQuestionPerPage = true, ShowProgress = true, ShowQuestionNumbers = true,
            ShowCountdown = true, AllowBackwardNavigation = true, AllowReview = true, AllowResume = true, AutoSubmitOnTimeout = true,
            AllowPartialScoring = true, AllowAnswerEditing = true,
            WelcomeTitle = form.Title, WelcomeMessage = form.Description,
            CompletionTitle = "تم إرسال إجاباتك بنجاح", ThankYouMessage = "شكرًا لك على مشاركتك!"
        };
        if (form.Type == FormType.Quiz)
        {
            v.ShowCountdown = true;
            v.PassingPercentage = 50;
            v.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = v.Id, Name = "ممتاز", MinPercentage = 85, MaxPercentage = 100, Color = "#16a34a", Order = 1 });
            v.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = v.Id, Name = "جيد جدًا", MinPercentage = 70, MaxPercentage = 84.99m, Color = "#2563eb", Order = 2 });
            v.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = v.Id, Name = "مقبول", MinPercentage = 50, MaxPercentage = 69.99m, Color = "#d97706", Order = 3 });
            v.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = v.Id, Name = "ضعيف", MinPercentage = 0, MaxPercentage = 49.99m, Color = "#dc2626", Order = 4 });
            v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = StandardParticipantFields.FullName, Label = "الاسم الكامل", Mode = FieldMode.Required, Order = 1 });
            v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = StandardParticipantFields.Phone, Label = "رقم الهاتف", Mode = FieldMode.Required, Order = 2 });
            v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = StandardParticipantFields.Department, Label = "الإدارة / القسم", Mode = FieldMode.Required, Order = 3 });
            v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = StandardParticipantFields.EmployeeId, Label = "الرقم الوظيفي", Mode = FieldMode.Optional, Order = 4 });
            v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = StandardParticipantFields.Email, Label = "البريد الإلكتروني", Mode = FieldMode.Optional, Order = 5 });
        }
        else
        {
            v.ShowResultsImmediately = false;
            foreach (var (key, label, order) in new[]
            {
                (StandardParticipantFields.FullName, "الاسم الكامل", 1), (StandardParticipantFields.Phone, "رقم الهاتف", 2),
                (StandardParticipantFields.Department, "الإدارة / القسم", 3), (StandardParticipantFields.EmployeeId, "الرقم الوظيفي", 4),
                (StandardParticipantFields.Email, "البريد الإلكتروني", 5)
            })
                v.ParticipantFields.Add(new FormParticipantField { FormVersionId = v.Id, FieldKey = key, Label = label, Mode = FieldMode.Optional, Order = order });
        }
        return v;
    }

    // ───────────────────────── Draft save ─────────────────────────
    private FormVersion CloneVersion(FormVersion source, int newVersionNumber)
    {
        var clone = new FormVersion
        {
            CompanyId = source.CompanyId, FormId = source.FormId, VersionNumber = newVersionNumber,
            Title = source.Title, Description = source.Description, CoverImageUrl = source.CoverImageUrl, LogoUrl = source.LogoUrl,
            Theme = source.Theme, PrimaryColor = source.PrimaryColor, SecondaryColor = source.SecondaryColor, BackgroundStyle = source.BackgroundStyle,
            FontFamily = source.FontFamily, WelcomeTitle = source.WelcomeTitle, WelcomeMessage = source.WelcomeMessage,
            CompletionTitle = source.CompletionTitle, CompletionMessage = source.CompletionMessage, ThankYouMessage = source.ThankYouMessage,
            StartAt = source.StartAt, EndAt = source.EndAt, TotalTimeLimitMinutes = source.TotalTimeLimitMinutes,
            PerQuestionTimeLimitSeconds = source.PerQuestionTimeLimitSeconds, ShowCountdown = source.ShowCountdown,
            AllowBackwardNavigation = source.AllowBackwardNavigation, AllowReview = source.AllowReview, AllowUnanswered = source.AllowUnanswered,
            AutoSubmitOnTimeout = source.AutoSubmitOnTimeout, AllowResume = source.AllowResume, MaxAttempts = source.MaxAttempts,
            AllowAnswerEditing = source.AllowAnswerEditing, RandomizeQuestions = source.RandomizeQuestions, RandomizeOptions = source.RandomizeOptions,
            OneQuestionPerPage = source.OneQuestionPerPage, ShowProgress = source.ShowProgress, ShowQuestionNumbers = source.ShowQuestionNumbers,
            ShowResultsImmediately = source.ShowResultsImmediately, ShowCorrectAnswers = source.ShowCorrectAnswers, ShowExplanations = source.ShowExplanations,
            AllowAnonymous = source.AllowAnonymous, AllowEditAfterSubmit = source.AllowEditAfterSubmit, PassingPercentage = source.PassingPercentage,
            AllowPartialScoring = source.AllowPartialScoring, NegativePerWrong = source.NegativePerWrong
        };
        var sectionMap = new Dictionary<Guid, Guid>();
        foreach (var s in source.Sections)
        {
            var ns = new FormSection { FormVersionId = clone.Id, Title = s.Title, Description = s.Description, Instructions = s.Instructions, Order = s.Order };
            sectionMap[s.Id] = ns.Id;
            clone.Sections.Add(ns);
        }
        var questionMap = new Dictionary<Guid, Guid>();
        foreach (var q in source.Questions) questionMap[q.Id] = Guid.NewGuid();
        foreach (var q in source.Questions)
        {
            var nq = new FormQuestion
            {
                Id = questionMap[q.Id], FormVersionId = clone.Id, SectionId = q.SectionId != null && sectionMap.TryGetValue(q.SectionId.Value, out var sid) ? sid : null,
                QuestionVersionId = q.QuestionVersionId, Order = q.Order, IsRequired = q.IsRequired, ScoreOverride = q.ScoreOverride,
                PartialScoring = q.PartialScoring, NegativePerWrong = q.NegativePerWrong, TimeLimitSeconds = q.TimeLimitSeconds,
                ShuffleOptions = q.ShuffleOptions, TitleOverride = q.TitleOverride
            };
            foreach (var c in q.Conditions)
                nq.Conditions.Add(new FormQuestionCondition
                {
                    FormQuestionId = nq.Id, DependsOnFormQuestionId = questionMap.GetValueOrDefault(c.DependsOnFormQuestionId, c.DependsOnFormQuestionId),
                    Operator = c.Operator, Value = c.Value, HideWhenMatched = c.HideWhenMatched
                });
            clone.Questions.Add(nq);
        }
        foreach (var f in source.ParticipantFields)
            clone.ParticipantFields.Add(new FormParticipantField { FormVersionId = clone.Id, FieldKey = f.FieldKey, Label = f.Label, Mode = f.Mode, IsCustom = f.IsCustom, Order = f.Order, IsRequiredForAnonymous = f.IsRequiredForAnonymous });
        foreach (var l in source.PerformanceLevels)
            clone.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = clone.Id, Name = l.Name, MinPercentage = l.MinPercentage, MaxPercentage = l.MaxPercentage, Color = l.Color, Order = l.Order });
        return clone;
    }

    private static string OptionSignature(IEnumerable<OptionDto> options) => JsonSerializer.Serialize(options.OrderBy(o => o.Order).Select(o => new
    {
        o.Id, o.Text, o.Description, o.ImageUrl,
        // Decimal scale differs between providers (0 vs 0.0 vs 0.0000): compare a normalized string so unchanged options are detected.
        Score = o.Score.ToString("G29", System.Globalization.CultureInfo.InvariantCulture),
        o.IsCorrect, o.IsExclusive, o.Sentiment
    }));

    private static OptionDto[] NormalizeRequestOptions(IEnumerable<OptionRequest> options, FormType type)
    {
        return options.Where(o => !string.IsNullOrWhiteSpace(o.Text)).Select((o, i) => new OptionDto(
            o.Id ?? Guid.Empty, o.Text.Trim(), o.Description, o.ImageUrl, i,
            type == FormType.Survey ? 0 : Math.Max(0, o.Score),
            type == FormType.Quiz && o.IsCorrect, o.IsExclusive, o.Sentiment)).ToArray();
    }

    private static bool SameSignature(QuestionVersion v, QuestionUpsertRequest req, FormType formType)
    {
        var reqOptions = NormalizeRequestOptions(req.Options ?? Array.Empty<OptionRequest>(), formType);
        var existingOptions = v.Options.OrderBy(o => o.Order).Select(o => new OptionDto(o.Id, o.Text, o.Description, o.ImageUrl, o.Order, o.Score, o.IsCorrect, o.IsExclusive, o.Sentiment?.ToString()));
        if (OptionSignature(existingOptions) != OptionSignature(reqOptions)) return false;

        var reqRows = (req.MatrixRows ?? Array.Empty<MatrixRowRequest>()).Where(r => !string.IsNullOrWhiteSpace(r.Label))
            .Select((r, i) => new { r.Id, Label = r.Label.Trim(), r.Description, Order = i, Correct = formType == FormType.Quiz ? r.CorrectOptionId : null }).ToList();
        var exRows = v.MatrixRows.OrderBy(r => r.Order).Select(r => new { r.Id, Label = r.Label, r.Description, r.Order, Correct = r.CorrectOptionId }).ToList();
        if (JsonSerializer.Serialize(reqRows) != JsonSerializer.Serialize(exRows)) return false;

        var reqCats = new List<Guid>();
        if (req.PrimaryCategoryId != null) reqCats.Add(req.PrimaryCategoryId.Value);
        reqCats.AddRange((req.SecondaryCategoryIds ?? Array.Empty<Guid>()).Where(id => id != req.PrimaryCategoryId));
        var exCats = new List<Guid>();
        if (v.PrimaryCategoryId != null) exCats.Add(v.PrimaryCategoryId.Value);
        exCats.AddRange(v.Categories.Where(c => !c.IsPrimary).Select(c => c.CategoryId).Where(id => id != v.PrimaryCategoryId));
        if (!reqCats.OrderBy(x => x).SequenceEqual(exCats.OrderBy(x => x))) return false;

        var reqTags = (req.Tags ?? Array.Empty<string>()).Select(t => t.Trim()).Where(t => t.Length > 0).OrderBy(t => t).ToArray();
        var exTags = v.QuestionTags.Where(t => t.Tag != null).Select(t => t.Tag!.Name).OrderBy(t => t).ToArray();
        if (!reqTags.SequenceEqual(exTags)) return false;

        var reqAccepted = (req.AcceptedAnswers ?? Array.Empty<string>()).Select(a => a.Trim()).Where(a => a.Length > 0).ToArray();
        var exAccepted = QuizEvaluator.ParseStringArray(v.AcceptedAnswersJson);
        return v.Title == req.Title.Trim() && v.Description == req.Description && v.Instructions == req.Instructions && v.ImageUrl == req.ImageUrl
               && v.AttachmentUrl == req.AttachmentUrl && v.Type.ToString() == req.Type && v.Difficulty.ToString() == req.Difficulty
               && v.ExpectedSeconds == req.ExpectedSeconds && v.IsRequired == req.IsRequired && v.NumericAnswer == (formType == FormType.Quiz ? req.NumericAnswer : null)
               && v.NumericTolerance == (formType == FormType.Quiz ? req.NumericTolerance : null) && v.ScaleMin == req.ScaleMin && v.ScaleMax == req.ScaleMax
               && v.ScaleMinLabel == req.ScaleMinLabel && v.ScaleMaxLabel == req.ScaleMaxLabel && v.RandomizeOptions == req.RandomizeOptions
               && v.ValidationJson == req.ValidationJson && reqAccepted.SequenceEqual(exAccepted);
    }

    public async Task<FormBuilderDto> SaveAsync(Guid id, FormBuilderSaveRequest req)
    {
        var form = await _db.Forms.Include(f => f.Versions).FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        if (!Enum.TryParse<FormType>(req.Type, true, out var reqType)) reqType = form.Type;
        if (reqType != form.Type)
        {
            if (await _db.FormSessions.IgnoreQueryFilters().AnyAsync(s => s.FormId == id))
                throw AppException.BadRequest("لا يمكن تغيير نوع النموذج بعد بدء المشاركات");
            form.Type = reqType;
        }
        var title = (req.Title ?? "").Trim();
        if (title.Length < 2) throw AppException.BadRequest("عنوان النموذج مطلوب");
        form.Title = title;
        form.Description = req.Description;

        var working = await _db.FormVersions
            .Include(v => v.Sections).Include(v => v.ParticipantFields).Include(v => v.PerformanceLevels)
            .Include(v => v.Questions).ThenInclude(q => q.Conditions)
            .Where(v => v.FormId == id).OrderByDescending(v => v.VersionNumber).FirstAsync();

        FormVersion target;
        // Previous versions of the questions being replaced (used to keep the same QuestionVersion when a question is unchanged).
        var previousVersions = new Dictionary<Guid, QuestionVersion>();
        if (form.CurrentVersionId != null && working.Id == form.CurrentVersionId)
        {
            // Published version is immutable: create a new working draft copy.
            // The draft starts empty and is filled by the incoming builder payload below.
            target = CloneVersion(working, working.VersionNumber + 1);
            target.Questions.Clear();
            target.Sections.Clear();
            target.ParticipantFields.Clear();
            target.PerformanceLevels.Clear();
            _db.FormVersions.Add(target);
        }
        else
        {
            target = working;
            // Clear draft children (not referenced by any session because the draft was never published).
            var oldQuestions = await _db.FormQuestions.Include(q => q.Conditions)
                .Include(q => q.QuestionVersion!).ThenInclude(v => v.Options)
                .Include(q => q.QuestionVersion!).ThenInclude(v => v.MatrixRows)
                .Include(q => q.QuestionVersion!).ThenInclude(v => v.Categories)
                .Include(q => q.QuestionVersion!).ThenInclude(v => v.QuestionTags).ThenInclude(t => t.Tag)
                .Include(q => q.QuestionVersion!).ThenInclude(v => v.PrimaryCategory)
                .Where(q => q.FormVersionId == target.Id).ToListAsync();
            foreach (var oq in oldQuestions.Where(x => x.QuestionVersion != null)) previousVersions[oq.Id] = oq.QuestionVersion!;
            _db.FormQuestionConditions.RemoveRange(oldQuestions.SelectMany(q => q.Conditions));
            _db.FormQuestions.RemoveRange(oldQuestions);
            _db.FormSections.RemoveRange(await _db.FormSections.Where(s => s.FormVersionId == target.Id).ToListAsync());
            _db.FormParticipantFields.RemoveRange(await _db.FormParticipantFields.Where(f => f.FormVersionId == target.Id).ToListAsync());
            _db.PerformanceLevels.RemoveRange(await _db.PerformanceLevels.Where(l => l.FormVersionId == target.Id).ToListAsync());
        }

        // Scalar settings
        target.Title = title; target.Description = req.Description; target.CoverImageUrl = req.CoverImageUrl; target.LogoUrl = req.LogoUrl;
        target.Theme = string.IsNullOrWhiteSpace(req.Theme) ? "default" : req.Theme;
        target.PrimaryColor = string.IsNullOrWhiteSpace(req.PrimaryColor) ? "#2563eb" : req.PrimaryColor;
        target.SecondaryColor = string.IsNullOrWhiteSpace(req.SecondaryColor) ? "#f97316" : req.SecondaryColor;
        target.BackgroundStyle = string.IsNullOrWhiteSpace(req.BackgroundStyle) ? "waves" : req.BackgroundStyle;
        target.FontFamily = string.IsNullOrWhiteSpace(req.FontFamily) ? "IBM Plex Sans Arabic" : req.FontFamily;
        target.WelcomeTitle = req.WelcomeTitle; target.WelcomeMessage = req.WelcomeMessage;
        target.CompletionTitle = req.CompletionTitle; target.CompletionMessage = req.CompletionMessage; target.ThankYouMessage = req.ThankYouMessage;
        if (req.StartAt != null && req.EndAt != null && req.EndAt <= req.StartAt) throw AppException.BadRequest("تاريخ النهاية يجب أن يكون بعد تاريخ البداية");
        target.StartAt = req.StartAt; target.EndAt = req.EndAt;
        target.TotalTimeLimitMinutes = req.TotalTimeLimitMinutes is > 0 ? req.TotalTimeLimitMinutes : null;
        target.PerQuestionTimeLimitSeconds = req.PerQuestionTimeLimitSeconds is > 0 ? req.PerQuestionTimeLimitSeconds : null;
        target.ShowCountdown = req.ShowCountdown; target.AllowBackwardNavigation = req.AllowBackwardNavigation; target.AllowReview = req.AllowReview;
        target.AllowUnanswered = req.AllowUnanswered; target.AutoSubmitOnTimeout = req.AutoSubmitOnTimeout; target.AllowResume = req.AllowResume;
        target.MaxAttempts = req.MaxAttempts is > 0 ? req.MaxAttempts : null; target.AllowAnswerEditing = req.AllowAnswerEditing;
        target.RandomizeQuestions = req.RandomizeQuestions; target.RandomizeOptions = req.RandomizeOptions; target.OneQuestionPerPage = req.OneQuestionPerPage;
        target.ShowProgress = req.ShowProgress; target.ShowQuestionNumbers = req.ShowQuestionNumbers; target.ShowResultsImmediately = req.ShowResultsImmediately;
        target.ShowCorrectAnswers = form.Type == FormType.Quiz && req.ShowCorrectAnswers; target.ShowExplanations = form.Type == FormType.Quiz && req.ShowExplanations;
        target.AllowAnonymous = req.AllowAnonymous; target.AllowEditAfterSubmit = form.Type == FormType.Quiz && req.AllowEditAfterSubmit;
        target.PassingPercentage = form.Type == FormType.Quiz ? req.PassingPercentage : null;
        target.AllowPartialScoring = req.AllowPartialScoring; target.NegativePerWrong = form.Type == FormType.Quiz ? Math.Max(0, req.NegativePerWrong) : 0;

        // Sections
        var sectionIds = new HashSet<Guid>();
        var sections = (req.Sections ?? Array.Empty<FormSectionDto>()).OrderBy(s => s.Order).ToList();
        for (var i = 0; i < sections.Count; i++)
        {
            var s = sections[i];
            if (string.IsNullOrWhiteSpace(s.Title)) throw AppException.BadRequest("عنوان القسم مطلوب");
            var sid = s.Id != null && s.Id != Guid.Empty && sectionIds.Add(s.Id.Value) ? s.Id.Value : Guid.NewGuid();
            sectionIds.Add(sid);
            _db.FormSections.Add(new FormSection { Id = sid, FormVersionId = target.Id, Title = s.Title.Trim(), Description = s.Description, Instructions = s.Instructions, Order = i });
        }

        // Participant fields
        var fieldKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var fields = (req.ParticipantFields ?? Array.Empty<FormParticipantFieldDto>()).OrderBy(f => f.Order).ToList();
        for (var i = 0; i < fields.Count; i++)
        {
            var f = fields[i];
            if (string.IsNullOrWhiteSpace(f.FieldKey) || !fieldKeys.Add(f.FieldKey.Trim())) throw AppException.BadRequest("حقول المشاركين تحتوي على تكرار أو مفتاح فارغ");
            if (!Enum.TryParse<FieldMode>(f.Mode, true, out var mode)) mode = FieldMode.Optional;
            _db.FormParticipantFields.Add(new FormParticipantField
            {
                FormVersionId = target.Id, FieldKey = f.FieldKey.Trim(), Label = string.IsNullOrWhiteSpace(f.Label) ? f.FieldKey.Trim() : f.Label.Trim(),
                Mode = mode, IsCustom = f.IsCustom, Order = i
            });
        }

        // Performance levels
        var levels = (req.PerformanceLevels ?? Array.Empty<PerformanceLevelDto>()).OrderBy(l => l.Order).ToList();
        for (var i = 0; i < levels.Count; i++)
        {
            var l = levels[i];
            if (string.IsNullOrWhiteSpace(l.Name)) throw AppException.BadRequest("اسم مستوى الأداء مطلوب");
            _db.PerformanceLevels.Add(new PerformanceLevel
            {
                FormVersionId = target.Id, Name = l.Name.Trim(), MinPercentage = Math.Clamp(l.MinPercentage, 0, 100),
                MaxPercentage = Math.Clamp(l.MaxPercentage, 0, 100), Color = l.Color ?? "#2563eb", Order = i
            });
        }

        // Questions
        var incoming = (req.Questions ?? Array.Empty<FormQuestionDto>()).OrderBy(q => q.Order).ToList();
        var qIds = new HashSet<Guid>();
        var fqIds = new Guid[incoming.Count];
        for (var i = 0; i < incoming.Count; i++)
        {
            var candidate = incoming[i].Id;
            var fqId = candidate != null && candidate != Guid.Empty && qIds.Add(candidate.Value) ? candidate.Value : Guid.NewGuid();
            qIds.Add(fqId);
            fqIds[i] = fqId;
        }

        var index = 0;
        for (var qi = 0; qi < incoming.Count; qi++)
        {
            var q = incoming[qi];
            var fqId = q.Id != null && q.Id != Guid.Empty && fqIds[qi] == q.Id.Value ? q.Id.Value : fqIds[qi];
            var reqUpsert = ToUpsertRequest(q);
            var mergedReq = reqUpsert;
            if (form.Type == FormType.Survey)
                mergedReq = mergedReq with { Options = (mergedReq.Options ?? Array.Empty<OptionRequest>()).Select(o => o with { IsCorrect = false, Score = 0 }).ToArray(), NumericAnswer = null, NumericTolerance = null, AcceptedAnswers = null };

            QuestionVersion qv;
            QuestionVersion? existing = null;
            if (q.BankQuestionId != null && q.QuestionVersionId != null)
            {
                existing = await _db.QuestionVersions.Include(v => v.Options).Include(v => v.MatrixRows).Include(v => v.Categories)
                    .Include(v => v.QuestionTags).ThenInclude(t => t.Tag).Include(v => v.PrimaryCategory)
                    .FirstOrDefaultAsync(v => v.Id == q.QuestionVersionId && v.QuestionId == q.BankQuestionId);
            }
            else if (previousVersions.TryGetValue(fqId, out var previous))
            {
                // Inline builder questions keep their existing immutable version (and option ids) when unchanged,
                // so conditional logic that references option ids stays valid across draft saves.
                existing = previous;
            }
            if (existing != null && SameSignature(existing, mergedReq, form.Type))
            {
                qv = existing;
            }
            else if (q.BankQuestionId != null && q.QuestionVersionId != null)
            {
                var bank = await _db.Questions.Include(x => x.Versions).FirstOrDefaultAsync(x => x.Id == q.BankQuestionId)
                           ?? throw AppException.BadRequest("السؤال المصدر غير موجود في بنك الأسئلة");
                var next = bank.Versions.Count == 0 ? 1 : bank.Versions.Max(v => v.VersionNumber) + 1;
                qv = await _questions.BuildVersionAsync(bank, form.Type, mergedReq, next, form.CompanyId);
                AddVersionGraph(qv);
            }
            else
            {
                // Inline new question gets its own bank entry so it is reusable and categorizable.
                var bank = new Question { CompanyId = form.CompanyId };
                qv = await _questions.BuildVersionAsync(bank, form.Type, mergedReq, 1, form.CompanyId);
                bank.CurrentVersionId = qv.Id;
                bank.Versions.Add(qv);
                _db.Questions.Add(bank);
            }

            var fq = new FormQuestion
            {
                Id = fqId, FormVersionId = target.Id, SectionId = q.SectionId != null && sectionIds.Contains(q.SectionId.Value) ? q.SectionId : null,
                QuestionVersionId = qv.Id, Order = index++, IsRequired = q.IsRequired, ScoreOverride = q.ScoreOverride,
                PartialScoring = q.PartialScoring, NegativePerWrong = form.Type == FormType.Quiz && q.NegativePerWrong is > 0 ? q.NegativePerWrong : null,
                TimeLimitSeconds = q.TimeLimitSeconds is > 0 ? q.TimeLimitSeconds : null, ShuffleOptions = q.ShuffleOptions, TitleOverride = q.TitleOverride
            };
            foreach (var c in q.Conditions ?? Array.Empty<FormQuestionConditionDto>())
            {
                if (!qIds.Contains(c.DependsOnFormQuestionId) || c.DependsOnFormQuestionId == fq.Id) continue;
                if (!Enum.TryParse<ConditionOperator>(c.Operator, true, out var op)) continue;
                fq.Conditions.Add(new FormQuestionCondition
                {
                    FormQuestionId = fq.Id, DependsOnFormQuestionId = c.DependsOnFormQuestionId, Operator = op, Value = c.Value, HideWhenMatched = c.HideWhenMatched
                });
            }
            _db.FormQuestions.Add(fq);
        }

        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.DraftSaved", "Form", form.Id.ToString(), $"حفظ مسودة النموذج: {title}", new { version = target.VersionNumber, questions = incoming.Count });
        return await GetBuilderAsync(id);
    }

    private void AddVersionGraph(QuestionVersion qv)
    {
        _db.QuestionVersions.Add(qv);
        foreach (var o in qv.Options) _db.QuestionOptions.Add(o);
        foreach (var r in qv.MatrixRows) _db.MatrixRows.Add(r);
        foreach (var c in qv.Categories) _db.QuestionCategories.Add(c);
        foreach (var t in qv.QuestionTags) _db.QuestionTags.Add(t);
    }

    private static QuestionUpsertRequest ToUpsertRequest(FormQuestionDto q) => new(
        q.Title, q.Description, q.Instructions, q.ImageUrl, q.AttachmentUrl, q.Type, q.Difficulty, q.ExpectedSeconds, q.IsRequired,
        q.PrimaryCategoryId, q.SecondaryCategoryIds, q.Tags,
        (q.Options ?? Array.Empty<OptionDto>()).Select(o => new OptionRequest(o.Id, o.Text, o.Description, o.ImageUrl, o.Score, o.IsCorrect, o.IsExclusive, o.Sentiment)).ToArray(),
        (q.MatrixRows ?? Array.Empty<MatrixRowDto>()).Select(r => new MatrixRowRequest(r.Id, r.Label, r.Description, r.CorrectOptionId)).ToArray(),
        q.NumericAnswer, q.NumericTolerance, q.AcceptedAnswers, q.ScaleMin, q.ScaleMax, q.ScaleMinLabel, q.ScaleMaxLabel, q.RandomizeOptions, q.ValidationJson);

    // ───────────────────────── Publish / lifecycle ─────────────────────────
    public async Task<PublishResultDto> PublishAsync(Guid id)
    {
        var form = await _db.Forms.Include(f => f.Versions).FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        if (form.Status == FormStatus.Archived) return new PublishResultDto(false, new[] { "لا يمكن نشر نموذج مؤرشف" }, null);
        var working = await _db.FormVersions
            .Include(v => v.Sections).Include(v => v.ParticipantFields).Include(v => v.PerformanceLevels)
            .Include(v => v.Questions).ThenInclude(q => q.Conditions)
            .Include(v => v.Questions).ThenInclude(q => q.QuestionVersion).ThenInclude(qv => qv.Options)
            .Where(v => v.FormId == id).OrderByDescending(v => v.VersionNumber).FirstAsync();

        var errors = new List<string>();
        if (working.Questions.Count == 0) errors.Add("أضف سؤالًا واحدًا على الأقل قبل النشر");
        if (form.Type == FormType.Quiz)
        {
            foreach (var fq in working.Questions)
            {
                var qv = fq.QuestionVersion!;
                if (qv.Options.Count > 0 && QuizEvaluator.IsSingleSelectOption(qv.Type) && qv.Options.Count(o => o.IsCorrect) != 1)
                    errors.Add($"السؤال «{qv.Title}»: يجب تحديد إجابة صحيحة واحدة");
                if (qv.Type == QuestionType.MultipleChoice && qv.Options.Count(o => o.IsCorrect) < 1)
                    errors.Add($"السؤال «{qv.Title}»: يجب تحديد إجابة صحيحة واحدة على الأقل");
            }
            if (!working.AllowAnonymous)
            {
                foreach (var key in new[] { StandardParticipantFields.FullName, StandardParticipantFields.Phone, StandardParticipantFields.Department })
                {
                    var f = working.ParticipantFields.FirstOrDefault(x => x.FieldKey == key);
                    if (f == null || f.Mode != FieldMode.Required)
                        errors.Add("الاختبار يتطلب بيانات المشارك (الاسم، الهاتف، القسم). فعّلها أو اسمح بالمشاركة المجهولة");
                }
            }
        }
        if (working.StartAt != null && working.EndAt != null && working.EndAt <= working.StartAt) errors.Add("نطاق الوقت غير صالح");
        foreach (var f in working.ParticipantFields.Where(f => f.IsCustom && string.IsNullOrWhiteSpace(f.Label)))
            errors.Add("أحد الحقول المخصصة بدون عنوان");

        if (errors.Count > 0) return new PublishResultDto(false, errors.Distinct().ToArray(), null);

        form.Status = working.StartAt != null && working.StartAt > DateTime.UtcNow ? FormStatus.Scheduled : FormStatus.Published;
        form.CurrentVersionId = working.Id;
        form.PublishedAt ??= DateTime.UtcNow;
        if (string.IsNullOrWhiteSpace(form.PublicToken)) form.PublicToken = TokenGenerator.NewToken();
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.Published", "Form", form.Id.ToString(), $"نشر النموذج: {form.Title} (الإصدار {working.VersionNumber})");
        return new PublishResultDto(true, Array.Empty<string>(), form.PublicToken);
    }

    public async Task<FormBuilderDto> SetStatusAsync(Guid id, FormStatus status)
    {
        var form = await _db.Forms.FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        if (status == FormStatus.Published && form.CurrentVersionId == null)
            throw AppException.BadRequest("انشر النموذج أولًا قبل إعادة فتحه");
        if (status == FormStatus.Paused && form.Status is not (FormStatus.Published or FormStatus.Scheduled))
            throw AppException.BadRequest("لا يمكن إيقاف نموذج غير منشور مؤقتًا");
        if (status == FormStatus.Closed && form.Status is not (FormStatus.Published or FormStatus.Scheduled or FormStatus.Paused))
            throw AppException.BadRequest("لا يمكن إغلاق نموذج غير منشور");
        form.Status = status;
        await _db.SaveChangesAsync();
        await _audit.LogAsync($"Form.{status}", "Form", form.Id.ToString(), $"تغيير حالة النموذج {form.Title} إلى {status}");
        return await GetBuilderAsync(id);
    }

    public async Task<FormBuilderDto> UpdateLinkAsync(Guid id, FormLinkUpdateRequest req)
    {
        var form = await _db.Forms.FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        if (req.TokenEnabled != null) form.TokenEnabled = req.TokenEnabled.Value;
        if (req.TokenExpiresAt != null) form.TokenExpiresAt = req.TokenExpiresAt;
        if (req.MaxResponses != null) form.MaxResponses = req.MaxResponses is > 0 ? req.MaxResponses : null;
        if (req.AllowMultipleAttempts != null) form.AllowMultipleAttempts = req.AllowMultipleAttempts.Value;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.LinkUpdated", "Form", form.Id.ToString(), $"تحديث إعدادات الرابط العام للنموذج {form.Title}", req);
        return await GetBuilderAsync(id);
    }

    public async Task<FormBuilderDto> RegenerateTokenAsync(Guid id)
    {
        var form = await _db.Forms.FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        form.PublicToken = TokenGenerator.NewToken();
        form.TokenEnabled = true;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.TokenRegenerated", "Form", form.Id.ToString(), $"إعادة توليد الرابط العام للنموذج {form.Title}");
        return await GetBuilderAsync(id);
    }

    public async Task<FormBuilderDto> DuplicateAsync(Guid id)
    {
        var source = await _db.Forms.AsNoTracking().Include(f => f.Versions).FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        var sourceWorking = await LoadWorkingVersionAsync(id);
        var copy = new Form
        {
            CompanyId = source.CompanyId, Title = source.Title + " (نسخة)", Description = source.Description, Type = source.Type,
            Status = FormStatus.Draft, PublicToken = TokenGenerator.NewToken(), StatsToken = TokenGenerator.NewToken(18),
            AllowMultipleAttempts = source.AllowMultipleAttempts, MaxResponses = source.MaxResponses
        };
        var version = CloneVersionForNewForm(sourceWorking, copy.Id, copy.CompanyId);
        copy.Versions.Add(version);
        _db.Forms.Add(copy);
        await _db.SaveChangesAsync();
        await _share.EnsureAsync(copy);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.Duplicated", "Form", copy.Id.ToString(), $"نسخ النموذج {source.Title}");
        return await GetBuilderAsync(copy.Id);
    }

    private FormVersion CloneVersionForNewForm(FormVersion source, Guid formId, Guid companyId)
    {
        var clone = new FormVersion
        {
            CompanyId = companyId, FormId = formId, VersionNumber = 1, Title = source.Title, Description = source.Description,
            CoverImageUrl = source.CoverImageUrl, LogoUrl = source.LogoUrl, Theme = source.Theme, PrimaryColor = source.PrimaryColor, SecondaryColor = source.SecondaryColor,
            BackgroundStyle = source.BackgroundStyle, FontFamily = source.FontFamily, WelcomeTitle = source.WelcomeTitle, WelcomeMessage = source.WelcomeMessage,
            CompletionTitle = source.CompletionTitle, CompletionMessage = source.CompletionMessage, ThankYouMessage = source.ThankYouMessage,
            StartAt = source.StartAt, EndAt = source.EndAt, TotalTimeLimitMinutes = source.TotalTimeLimitMinutes, PerQuestionTimeLimitSeconds = source.PerQuestionTimeLimitSeconds,
            ShowCountdown = source.ShowCountdown, AllowBackwardNavigation = source.AllowBackwardNavigation, AllowReview = source.AllowReview, AllowUnanswered = source.AllowUnanswered,
            AutoSubmitOnTimeout = source.AutoSubmitOnTimeout, AllowResume = source.AllowResume, MaxAttempts = source.MaxAttempts, AllowAnswerEditing = source.AllowAnswerEditing,
            RandomizeQuestions = source.RandomizeQuestions, RandomizeOptions = source.RandomizeOptions, OneQuestionPerPage = source.OneQuestionPerPage,
            ShowProgress = source.ShowProgress, ShowQuestionNumbers = source.ShowQuestionNumbers, ShowResultsImmediately = source.ShowResultsImmediately,
            ShowCorrectAnswers = source.ShowCorrectAnswers, ShowExplanations = source.ShowExplanations, AllowAnonymous = source.AllowAnonymous,
            AllowEditAfterSubmit = source.AllowEditAfterSubmit, PassingPercentage = source.PassingPercentage, AllowPartialScoring = source.AllowPartialScoring,
            NegativePerWrong = source.NegativePerWrong
        };
        var sectionMap = new Dictionary<Guid, Guid>();
        foreach (var s in source.Sections)
        {
            var ns = new FormSection { FormVersionId = clone.Id, Title = s.Title, Description = s.Description, Instructions = s.Instructions, Order = s.Order };
            sectionMap[s.Id] = ns.Id;
            clone.Sections.Add(ns);
        }
        var qMap = source.Questions.ToDictionary(q => q.Id, _ => Guid.NewGuid());
        foreach (var q in source.Questions)
        {
            var nq = new FormQuestion
            {
                Id = qMap[q.Id], FormVersionId = clone.Id, SectionId = q.SectionId != null && sectionMap.TryGetValue(q.SectionId.Value, out var sid) ? sid : null,
                QuestionVersionId = q.QuestionVersionId, Order = q.Order, IsRequired = q.IsRequired, ScoreOverride = q.ScoreOverride, PartialScoring = q.PartialScoring,
                NegativePerWrong = q.NegativePerWrong, TimeLimitSeconds = q.TimeLimitSeconds, ShuffleOptions = q.ShuffleOptions, TitleOverride = q.TitleOverride
            };
            foreach (var c in q.Conditions)
                nq.Conditions.Add(new FormQuestionCondition
                {
                    FormQuestionId = nq.Id, DependsOnFormQuestionId = qMap.GetValueOrDefault(c.DependsOnFormQuestionId, c.DependsOnFormQuestionId),
                    Operator = c.Operator, Value = c.Value, HideWhenMatched = c.HideWhenMatched
                });
            clone.Questions.Add(nq);
        }
        foreach (var f in source.ParticipantFields)
            clone.ParticipantFields.Add(new FormParticipantField { FormVersionId = clone.Id, FieldKey = f.FieldKey, Label = f.Label, Mode = f.Mode, IsCustom = f.IsCustom, Order = f.Order });
        foreach (var l in source.PerformanceLevels)
            clone.PerformanceLevels.Add(new PerformanceLevel { FormVersionId = clone.Id, Name = l.Name, MinPercentage = l.MinPercentage, MaxPercentage = l.MaxPercentage, Color = l.Color, Order = l.Order });
        return clone;
    }

    public async Task DeleteAsync(Guid id)
    {
        var form = await _db.Forms.FirstOrDefaultAsync(f => f.Id == id) ?? throw AppException.NotFound("النموذج غير موجود");
        form.IsDeleted = true;
        form.Status = FormStatus.Archived;
        form.TokenEnabled = false;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Form.Deleted", "Form", id.ToString(), $"حذف النموذج {form.Title}");
    }

    /// <summary>Append existing question versions (e.g. from AI import) to the working draft of a form.</summary>
    public async Task<int> AppendQuestionsAsync(Guid formId, IReadOnlyList<QuestionVersion> versions)
    {
        var form = await _db.Forms.Include(f => f.Versions).FirstOrDefaultAsync(f => f.Id == formId) ?? throw AppException.NotFound("النموذج غير موجود");
        var working = await _db.FormVersions.Include(v => v.Questions).Where(v => v.FormId == formId)
            .OrderByDescending(v => v.VersionNumber).FirstAsync();
        if (form.CurrentVersionId != null && working.Id == form.CurrentVersionId)
        {
            // Working copy equals published version: create a new editable draft so history is preserved.
            var graph = await LoadVersionGraphAsync(working.Id);
            var draft = CloneVersionForNewForm(graph, formId, form.CompanyId);
            draft.VersionNumber = working.VersionNumber + 1;
            draft.Title = form.Title; draft.Description = form.Description;
            _db.FormVersions.Add(draft);
            await _db.SaveChangesAsync();
            working = draft;
        }
        var order = working.Questions.Count == 0 ? 0 : working.Questions.Max(q => q.Order) + 1;
        foreach (var v in versions)
        {
            var existingBankQuestionId = await _db.Questions.Where(q => q.CurrentVersionId == v.Id).Select(q => (Guid?)q.Id).FirstOrDefaultAsync();
            if (existingBankQuestionId == null) throw AppException.BadRequest("إصدار السؤال غير موجود في بنك الأسئلة");
            _db.FormQuestions.Add(new FormQuestion { FormVersionId = working.Id, QuestionVersionId = v.Id, Order = order++, IsRequired = true });
        }
        await _db.SaveChangesAsync();
        return versions.Count;
    }
}
