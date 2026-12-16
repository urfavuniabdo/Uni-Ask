using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Application.Evaluation;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class QuestionBankService
{
    private readonly UniAskDbContext _db;
    private readonly IAuditService _audit;
    private readonly TaxonomyService _taxonomy;

    public QuestionBankService(UniAskDbContext db, IAuditService audit, TaxonomyService taxonomy)
    {
        _db = db;
        _audit = audit;
        _taxonomy = taxonomy;
    }

    public static readonly QuestionType[] OptionTypes =
    {
        QuestionType.SingleChoice, QuestionType.MultipleChoice, QuestionType.TrueFalse, QuestionType.YesNo,
        QuestionType.Dropdown, QuestionType.RatingScale, QuestionType.Ranking, QuestionType.Matrix, QuestionType.MultiStatement
    };

    public static bool UsesOptions(QuestionType t) => OptionTypes.Contains(t);
    public static bool IsSingleSelect(QuestionType t) => t is QuestionType.SingleChoice or QuestionType.Dropdown or QuestionType.TrueFalse or QuestionType.YesNo or QuestionType.RatingScale;

    public async Task<(QuestionDto[] items, int total)> ListAsync(string? search, Guid? categoryId, string? type, string? difficulty, string? tag,
        Guid? sourceDocumentId, bool archived, bool includeArchived, int? page, int? pageSize)
    {
        var (p, size) = Paging.Normalize(page, pageSize, 20);
        var q = _db.Questions.AsNoTracking().Include(x => x.Versions).AsQueryable();
        if (!includeArchived) q = q.Where(x => x.IsArchived == archived);

        var rows = await q.OrderByDescending(x => x.UpdatedAt ?? x.CreatedAt).ToListAsync();
        var currentIds = rows.Where(r => r.CurrentVersionId != null).Select(r => r.CurrentVersionId!.Value).ToList();
        var versions = await _db.QuestionVersions.AsNoTracking()
            .Where(v => currentIds.Contains(v.Id))
            .Include(v => v.Options).Include(v => v.MatrixRows).Include(v => v.Categories).ThenInclude(c => c.Category)
            .Include(v => v.QuestionTags).ThenInclude(t => t.Tag).Include(v => v.PrimaryCategory)
            .ToDictionaryAsync(v => v.Id);

        var usage = await _db.FormQuestions.AsNoTracking()
            .Where(fq => fq.QuestionVersion != null && currentIds.Contains(fq.QuestionVersionId))
            .Select(fq => fq.QuestionVersionId).GroupBy(id => id).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        var versionQuestion = versions.Values.ToDictionary(v => v.Id, v => v.QuestionId);
        var usageByQuestion = usage.GroupBy(u => versionQuestion.GetValueOrDefault(u.Key, Guid.Empty)).ToDictionary(g => g.Key, g => g.Sum(x => x.Value));

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            rows = rows.Where(r => versions.TryGetValue(r.CurrentVersionId ?? Guid.Empty, out var v) && (v.Title.Contains(s, StringComparison.OrdinalIgnoreCase) || (v.Description ?? "").Contains(s, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<QuestionType>(type, true, out var qt))
            rows = rows.Where(r => versions.TryGetValue(r.CurrentVersionId ?? Guid.Empty, out var v) && v.Type == qt).ToList();
        if (!string.IsNullOrWhiteSpace(difficulty) && Enum.TryParse<Difficulty>(difficulty, true, out var df))
            rows = rows.Where(r => versions.TryGetValue(r.CurrentVersionId ?? Guid.Empty, out var v) && v.Difficulty == df).ToList();
        if (categoryId != null)
            rows = rows.Where(r => versions.TryGetValue(r.CurrentVersionId ?? Guid.Empty, out var v) && v.Categories.Any(c => c.CategoryId == categoryId)).ToList();
        if (!string.IsNullOrWhiteSpace(tag))
            rows = rows.Where(r => versions.TryGetValue(r.CurrentVersionId ?? Guid.Empty, out var v) && v.QuestionTags.Any(t => t.Tag != null && t.Tag.Name == tag)).ToList();
        if (sourceDocumentId != null)
            rows = rows.Where(r => r.SourceDocumentId == sourceDocumentId).ToList();

        var total = rows.Count;
        var items = rows.Skip((p - 1) * size).Take(size)
            .Where(r => r.CurrentVersionId != null && versions.ContainsKey(r.CurrentVersionId.Value))
            .Select(r => Map(r, versions[r.CurrentVersionId!.Value], usageByQuestion.GetValueOrDefault(r.Id)))
            .ToArray();
        return (items, total);
    }

    public async Task<QuestionDto> GetAsync(Guid id)
    {
        var question = await _db.Questions.AsNoTracking().FirstOrDefaultAsync(q => q.Id == id) ?? throw AppException.NotFound("السؤال غير موجود");
        if (question.CurrentVersionId == null) throw AppException.NotFound("لا يوجد إصدار للسؤال");
        var version = await LoadVersionAsync(question.CurrentVersionId.Value);
        var usage = await _db.FormQuestions.AsNoTracking().CountAsync(fq => fq.QuestionVersion != null && fq.QuestionVersion.QuestionId == id);
        return Map(question, version, usage);
    }

    private Task<QuestionVersion?> LoadVersionAsync(Guid versionId) =>
        _db.QuestionVersions.AsNoTracking()
            .Include(v => v.Options).Include(v => v.MatrixRows).Include(v => v.Categories).ThenInclude(c => c.Category)
            .Include(v => v.QuestionTags).ThenInclude(t => t.Tag).Include(v => v.PrimaryCategory)
            .FirstOrDefaultAsync(v => v.Id == versionId);

    public static QuestionDto Map(Question q, QuestionVersion v, int usage) => new(
        q.Id, q.CurrentVersionId, q.IsArchived, v.Id, v.Title, v.Description, v.Instructions, v.ImageUrl, v.AttachmentUrl, v.Type.ToString(), v.Difficulty.ToString(),
        v.ExpectedSeconds, v.IsRequired, v.PrimaryCategoryId, v.PrimaryCategory?.Name,
        v.Categories.OrderByDescending(c => c.IsPrimary).Select(c => new QuestionCategoryDto(c.CategoryId, c.Category?.Name ?? "", c.Category?.Color, c.IsPrimary, c.Weight)).ToArray(),
        v.QuestionTags.Where(t => t.Tag != null).Select(t => new QuestionTagDto(t.TagId, t.Tag!.Name, t.Tag.Color)).ToArray(),
        v.IsAiGenerated, v.IsApproved, v.VersionNumber,
        v.Options.OrderBy(o => o.Order).Select(o => new OptionDto(o.Id, o.Text, o.Description, o.ImageUrl, o.Order, o.Score, o.IsCorrect, o.IsExclusive, o.Sentiment?.ToString())).ToArray(),
        v.MatrixRows.OrderBy(r => r.Order).Select(r => new MatrixRowDto(r.Id, r.Label, r.Description, r.Order, r.CorrectOptionId)).ToArray(),
        v.NumericAnswer, v.NumericTolerance, QuizEvaluator.ParseStringArray(v.AcceptedAnswersJson), v.ScaleMin, v.ScaleMax, v.ScaleMinLabel, v.ScaleMaxLabel,
        v.RandomizeOptions, v.ValidationJson, q.CreatedAt, q.UpdatedAt, usage, q.SourceDocumentId);

    /// <summary>Validates a question configuration for a form type and builds a new immutable QuestionVersion.</summary>
    public async Task<QuestionVersion> BuildVersionAsync(Question question, FormType formType, QuestionUpsertRequest req, int versionNumber, Guid companyId, bool isAiGenerated = false, bool isApproved = true)
    {
        var title = (req.Title ?? "").Trim();
        if (title.Length < 2) throw AppException.BadRequest("نص السؤال مطلوب");
        if (!Enum.TryParse<QuestionType>(req.Type, true, out var type)) throw AppException.BadRequest("نوع السؤال غير صالح");
        if (!Enum.TryParse<Difficulty>(req.Difficulty, true, out var difficulty)) difficulty = Difficulty.Medium;

        var version = new QuestionVersion
        {
            CompanyId = companyId, QuestionId = question.Id, VersionNumber = versionNumber, Title = title,
            Description = req.Description, Instructions = req.Instructions, ImageUrl = req.ImageUrl, AttachmentUrl = req.AttachmentUrl,
            Type = type, Difficulty = difficulty, ExpectedSeconds = req.ExpectedSeconds, IsRequired = req.IsRequired,
            ScaleMin = req.ScaleMin, ScaleMax = req.ScaleMax, ScaleMinLabel = req.ScaleMinLabel, ScaleMaxLabel = req.ScaleMaxLabel,
            RandomizeOptions = req.RandomizeOptions, ValidationJson = req.ValidationJson,
            IsAiGenerated = isAiGenerated, IsApproved = isApproved, PrimaryCategoryId = req.PrimaryCategoryId
        };

        var options = new List<QuestionOption>();
        var reqOptions = (req.Options ?? Array.Empty<OptionRequest>()).Where(o => !string.IsNullOrWhiteSpace(o.Text)).ToList();

        if (type == QuestionType.TrueFalse && reqOptions.Count == 0)
            reqOptions = new List<OptionRequest> { new(null, "صح", null, null, 1, true, false, null), new(null, "خطأ", null, null, 0, false, false, null) };
        if (type == QuestionType.YesNo && reqOptions.Count == 0)
            reqOptions = new List<OptionRequest> { new(null, "نعم", null, null, 1, true, false, null), new(null, "لا", null, null, 0, false, false, null) };

        if (UsesOptions(type))
        {
            if (reqOptions.Count < 2) throw AppException.BadRequest($"السؤال «{title}» يحتاج خيارين على الأقل");
            var seenIds = new HashSet<Guid>();
            for (var i = 0; i < reqOptions.Count; i++)
            {
                var ro = reqOptions[i];
                var optId = ro.Id ?? Guid.NewGuid();
                // Option ids are globally unique: never reuse an id already owned by an older version.
                if (ro.Id != null && ro.Id != Guid.Empty && await _db.QuestionOptions.IgnoreQueryFilters().AnyAsync(o => o.Id == optId))
                    optId = Guid.NewGuid();
                if (!seenIds.Add(optId)) optId = Guid.NewGuid();
                options.Add(new QuestionOption
                {
                    Id = optId, QuestionVersionId = version.Id, Text = ro.Text.Trim(), Description = ro.Description, ImageUrl = ro.ImageUrl,
                    Order = i,
                    Score = formType == FormType.Survey ? 0 : Math.Max(0, ro.Score),
                    IsCorrect = formType == FormType.Quiz && ro.IsCorrect,
                    IsExclusive = ro.IsExclusive,
                    Sentiment = Enum.TryParse<Sentiment>(ro.Sentiment, true, out var st) ? st : null
                });
            }

            if (formType == FormType.Quiz)
            {
                var correctCount = options.Count(o => o.IsCorrect);
                if (IsSingleSelect(type) && correctCount != 1)
                    throw AppException.BadRequest($"السؤال «{title}»: يجب تحديد إجابة صحيحة واحدة فقط");
                if (type == QuestionType.MultipleChoice && correctCount < 1)
                    throw AppException.BadRequest($"السؤال «{title}»: يجب تحديد إجابة صحيحة واحدة على الأقل");
                foreach (var o in options.Where(o => o.IsCorrect && o.Score <= 0 && type is QuestionType.MultipleChoice))
                    o.Score = 1;
            }
        }

        if (type is QuestionType.Matrix or QuestionType.MultiStatement)
        {
            var rows = (req.MatrixRows ?? Array.Empty<MatrixRowRequest>()).Where(r => !string.IsNullOrWhiteSpace(r.Label)).ToList();
            if (rows.Count == 0) throw AppException.BadRequest($"السؤال «{title}» يحتاج صفوفًا على الأقل");
            for (var i = 0; i < rows.Count; i++)
            {
                var row = rows[i];
                Guid? correct = row.CorrectOptionId;
                if (correct != null && !options.Any(o => o.Id == correct)) correct = null;
                if (formType == FormType.Quiz && correct == null && options.Count > 0)
                    throw AppException.BadRequest($"السؤال «{title}»: حدد الإجابة الصحيحة للصف «{row.Label}»");
                version.MatrixRows.Add(new MatrixRow
                {
                    Id = row.Id != null && row.Id != Guid.Empty && !version.MatrixRows.Any(x => x.Id == row.Id) ? row.Id.Value : Guid.NewGuid(),
                    QuestionVersionId = version.Id, Label = row.Label.Trim(), Description = row.Description, Order = i,
                    CorrectOptionId = formType == FormType.Quiz ? correct : null
                });
            }
        }

        if (formType == FormType.Quiz)
        {
            if (type == QuestionType.Numeric && req.NumericAnswer == null)
                throw AppException.BadRequest($"السؤال «{title}»: الإجابة الرقمية الصحيحة مطلوبة");
            if (type == QuestionType.LinearScale && req.NumericAnswer == null)
                throw AppException.BadRequest($"السؤال «{title}»: درجة المقياس الصحيحة مطلوبة");
            version.NumericAnswer = req.NumericAnswer;
            version.NumericTolerance = req.NumericTolerance;
            version.AcceptedAnswersJson = req.AcceptedAnswers is { Length: > 0 } ? JsonSerializer.Serialize(req.AcceptedAnswers.Where(a => !string.IsNullOrWhiteSpace(a)).Select(a => a.Trim())) : null;
        }
        else
        {
            // Surveys never have correct answers or grading data.
            foreach (var o in options) { o.IsCorrect = false; o.Score = 0; }
            version.NumericAnswer = null;
            version.NumericTolerance = null;
            version.AcceptedAnswersJson = null;
            version.MatrixRows.Clear();
            foreach (var row in req.MatrixRows ?? Array.Empty<MatrixRowRequest>())
            {
                if (string.IsNullOrWhiteSpace(row.Label)) continue;
                version.MatrixRows.Add(new MatrixRow { QuestionVersionId = version.Id, Label = row.Label.Trim(), Description = row.Description, Order = version.MatrixRows.Count });
            }
        }

        // Categories: one primary + multiple secondary (validated within company).
        var categoryIds = new List<(Guid id, bool primary)>();
        if (req.PrimaryCategoryId != null) categoryIds.Add((req.PrimaryCategoryId.Value, true));
        foreach (var id in (req.SecondaryCategoryIds ?? Array.Empty<Guid>()).Distinct())
            if (id != req.PrimaryCategoryId) categoryIds.Add((id, false));
        if (categoryIds.Count > 0)
        {
            var validIds = await _db.Categories.AsNoTracking().Where(c => categoryIds.Select(x => x.id).Contains(c.Id)).Select(c => c.Id).ToListAsync();
            foreach (var id in categoryIds.Select(c => c.id).Where(id => !validIds.Contains(id)))
                throw AppException.BadRequest("تصنيف غير موجود أو لا يخص الشركة الحالية");
            version.PrimaryCategoryId = req.PrimaryCategoryId;
            foreach (var (id, primary) in categoryIds)
                version.Categories.Add(new QuestionCategory { QuestionVersionId = version.Id, CategoryId = id, IsPrimary = primary, Weight = 1m });
        }

        if (req.Tags is { Length: > 0 })
        {
            var tags = await _taxonomy.EnsureTagsAsync(req.Tags);
            foreach (var t in tags) version.QuestionTags.Add(new QuestionTag { QuestionVersionId = version.Id, TagId = t.Id, Tag = t });
        }

        version.Options.AddRange(options);
        return version;
    }

    public async Task<QuestionDto> CreateAsync(FormType formType, QuestionUpsertRequest req, Guid? sourceDocumentId = null, bool isAiGenerated = false, bool isApproved = true)
    {
        var question = new Question { CompanyId = _db.TenantId, SourceDocumentId = sourceDocumentId };
        var version = await BuildVersionAsync(question, formType, req, 1, _db.TenantId, isAiGenerated, isApproved);
        question.CurrentVersionId = version.Id;
        question.Versions.Add(version);
        _db.Questions.Add(question);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Question.Created", "Question", question.Id.ToString(), $"إنشاء سؤال: {version.Title}");
        return await GetAsync(question.Id);
    }

    public async Task<QuestionDto> UpdateAsync(Guid id, FormType? formType, QuestionUpsertRequest req)
    {
        var question = await _db.Questions.Include(q => q.Versions).FirstOrDefaultAsync(q => q.Id == id) ?? throw AppException.NotFound("السؤال غير موجود");
        var type = formType ?? await GuessTypeFromUsageAsync(id);
        var nextNumber = question.Versions.Count == 0 ? 1 : question.Versions.Max(v => v.VersionNumber) + 1;
        var version = await BuildVersionAsync(question, type, req, nextNumber, question.CompanyId, isAiGenerated: false, isApproved: true);
        question.Versions.Add(version);
        // The parent is already tracked, so the new version must be added explicitly; otherwise EF treats the
        // client-generated key as an existing row and issues an UPDATE.
        _db.QuestionVersions.Add(version);
        question.CurrentVersionId = version.Id;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Question.VersionCreated", "Question", question.Id.ToString(), $"إصدار جديد ({nextNumber}) للسؤال: {version.Title}");
        return await GetAsync(question.Id);
    }

    /// <summary>Forms referencing old versions keep them; only new usage picks the latest version.</summary>
    private async Task<FormType> GuessTypeFromUsageAsync(Guid questionId)
    {
        var usage = await _db.FormQuestions.AsNoTracking()
            .Where(fq => fq.QuestionVersion != null && fq.QuestionVersion.QuestionId == questionId)
            .Join(_db.FormVersions.AsNoTracking().IgnoreQueryFilters(), fq => fq.FormVersionId, fv => fv.Id, (fq, fv) => fv.FormId)
            .Join(_db.Forms.IgnoreQueryFilters().AsNoTracking(), fid => fid, f => f.Id, (fid, f) => f.Type)
            .GroupBy(t => t).Select(g => new { g.Key, Count = g.Count() }).OrderByDescending(x => x.Count).FirstOrDefaultAsync();
        return usage?.Key ?? FormType.Quiz;
    }

    public async Task<QuestionDto> ArchiveAsync(Guid id, bool archived)
    {
        var question = await _db.Questions.FirstOrDefaultAsync(q => q.Id == id) ?? throw AppException.NotFound("السؤال غير موجود");
        question.IsArchived = archived;
        await _db.SaveChangesAsync();
        await _audit.LogAsync(archived ? "Question.Archived" : "Question.Restored", "Question", id.ToString());
        return await GetAsync(id);
    }

    public async Task<QuestionDto> DuplicateAsync(Guid id)
    {
        var source = await _db.Questions.AsNoTracking().FirstOrDefaultAsync(q => q.Id == id) ?? throw AppException.NotFound("السؤال غير موجود");
        if (source.CurrentVersionId == null) throw AppException.BadRequest("السؤال بدون إصدار");
        var sv = await LoadVersionAsync(source.CurrentVersionId.Value) ?? throw AppException.BadRequest("السؤال بدون إصدار");
        var req = ToUpsertRequest(sv);
        var question = new Question { CompanyId = source.CompanyId, SourceDocumentId = source.SourceDocumentId };
        var version = await BuildVersionAsync(question, FormType.Quiz, req, 1, source.CompanyId);
        // keep survey semantics when the source was not a quiz: derive from option scores
        if (sv.Options.Count > 0 && sv.Options.All(o => !o.IsCorrect && o.Score == 0)) version = await BuildVersionAsync(question, FormType.Survey, req, 1, source.CompanyId);
        question.CurrentVersionId = version.Id;
        question.Versions.Add(version);
        _db.Questions.Add(question);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Question.Duplicated", "Question", question.Id.ToString(), $"نسخ السؤال: {version.Title}");
        return await GetAsync(question.Id);
    }

    public static QuestionUpsertRequest ToUpsertRequest(QuestionVersion v) => new(
        v.Title, v.Description, v.Instructions, v.ImageUrl, v.AttachmentUrl, v.Type.ToString(), v.Difficulty.ToString(), v.ExpectedSeconds, v.IsRequired,
        v.PrimaryCategoryId, v.Categories.Where(c => !c.IsPrimary).Select(c => c.CategoryId).ToArray(),
        v.QuestionTags.Where(t => t.Tag != null).Select(t => t.Tag!.Name).ToArray(),
        v.Options.OrderBy(o => o.Order).Select(o => new OptionRequest(o.Id, o.Text, o.Description, o.ImageUrl, o.Score, o.IsCorrect, o.IsExclusive, o.Sentiment?.ToString())).ToArray(),
        v.MatrixRows.OrderBy(r => r.Order).Select(r => new MatrixRowRequest(r.Id, r.Label, r.Description, r.CorrectOptionId)).ToArray(),
        v.NumericAnswer, v.NumericTolerance, QuizEvaluator.ParseStringArray(v.AcceptedAnswersJson), v.ScaleMin, v.ScaleMax, v.ScaleMinLabel, v.ScaleMaxLabel,
        v.RandomizeOptions, v.ValidationJson);

    public async Task<QuestionDto[]> BulkClassifyAsync(Guid[] questionIds, Guid? primaryCategoryId, Guid[]? secondaryCategoryIds, string[]? addTags)
    {
        var results = new List<QuestionDto>();
        foreach (var id in questionIds.Distinct())
        {
            var question = await _db.Questions.Include(q => q.Versions).FirstOrDefaultAsync(q => q.Id == id);
            if (question?.CurrentVersionId == null) continue;
            var current = await LoadVersionAsync(question.CurrentVersionId.Value);
            if (current == null) continue;
            var req = ToUpsertRequest(current);
            var type = current.Options.Count > 0 && current.Options.All(o => !o.IsCorrect && o.Score == 0) ? FormType.Survey : FormType.Quiz;
            req = req with
            {
                PrimaryCategoryId = primaryCategoryId ?? req.PrimaryCategoryId,
                SecondaryCategoryIds = secondaryCategoryIds ?? req.SecondaryCategoryIds,
                Tags = (req.Tags ?? Array.Empty<string>()).Concat(addTags ?? Array.Empty<string>()).Distinct().ToArray()
            };
            results.Add(await UpdateAsync(id, type, req));
        }
        await _audit.LogAsync("Question.BulkClassified", "Question", null, $"تصنيف جماعي لعدد {results.Count} سؤال");
        return results.ToArray();
    }

    public async Task DeleteAsync(Guid id)
    {
        var question = await _db.Questions.FirstOrDefaultAsync(q => q.Id == id) ?? throw AppException.NotFound("السؤال غير موجود");
        var inUse = await _db.FormQuestions.AnyAsync(fq => fq.QuestionVersion != null && fq.QuestionVersion.QuestionId == id);
        if (inUse) throw AppException.Conflict("السؤال مستخدم في نماذج. يمكنك أرشفته بدلًا من حذفه");
        question.IsDeleted = true;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Question.Deleted", "Question", id.ToString(), $"حذف السؤال: {question.Id}");
    }
}
