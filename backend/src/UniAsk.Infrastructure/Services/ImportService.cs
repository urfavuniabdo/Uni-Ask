using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Application.Evaluation;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class ImportService
{
    private readonly UniAskDbContext _db;
    private readonly IAuditService _audit;
    private readonly IBackgroundQueue _queue;
    private readonly QuestionBankService _questions;
    private readonly FormService _forms;
    private readonly IRealtimeNotifier _realtime;

    public ImportService(UniAskDbContext db, IAuditService audit, IBackgroundQueue queue, QuestionBankService questions, FormService forms, IRealtimeNotifier realtime)
    {
        _db = db;
        _audit = audit;
        _queue = queue;
        _questions = questions;
        _forms = forms;
        _realtime = realtime;
    }

    public async Task<ImportJobDetailDto> CreateJobAsync(string? title, List<FileUpload> files)
    {
        if (files.Count == 0) throw AppException.BadRequest("ارفع ملفًا واحدًا على الأقل");
        if (files.Count > 10) throw AppException.BadRequest("الحد الأقصى 10 ملفات في كل عملية استيراد");
        var job = new ImportJob
        {
            CompanyId = _db.TenantId, Title = string.IsNullOrWhiteSpace(title) ? "استيراد أسئلة " + DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm") : title!.Trim(),
            Status = ImportJobStatus.Uploaded, StatusMessage = "تم رفع الملفات وبانتظار المعالجة", CreatedByUserId = CurrentUserId
        };
        _db.ImportJobs.Add(job);
        foreach (var f in files)
        {
            _db.ImportedDocuments.Add(new ImportedDocument
            {
                CompanyId = job.CompanyId, ImportJobId = job.Id, FileUploadId = f.Id, OriginalName = f.OriginalName,
                MimeType = f.ContentType, SizeBytes = f.SizeBytes, Status = "Pending"
            });
        }
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.Uploaded", "ImportJob", job.Id.ToString(), $"رفع مستندات للاستيراد ({files.Count} ملف)", new { files = files.Select(f => f.OriginalName) });
        await _queue.EnqueueImportAsync(job.CompanyId, job.Id);
        return await GetDetailAsync(job.Id);
    }

    public async Task<ImportJobListItemDto[]> ListAsync(string? status)
    {
        var q = _db.ImportJobs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ImportJobStatus>(status, true, out var st)) q = q.Where(j => j.Status == st);
        var jobs = await q.OrderByDescending(j => j.CreatedAt).Take(100).ToListAsync();
        var ids = jobs.Select(j => j.Id).ToList();
        var docCounts = await _db.ImportedDocuments.AsNoTracking().Where(d => ids.Contains(d.ImportJobId)).GroupBy(d => d.ImportJobId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        var drafts = await _db.ImportDraftQuestions.AsNoTracking().Where(d => ids.Contains(d.ImportJobId)).Select(d => new { d.ImportJobId, d.Status }).ToListAsync();
        return jobs.Select(j =>
        {
            var list = drafts.Where(d => d.ImportJobId == j.Id).ToList();
            return new ImportJobListItemDto(j.Id, j.Title, j.Status.ToString(), j.StatusMessage, j.Error, docCounts.GetValueOrDefault(j.Id),
                list.Count, list.Count(x => x.Status == ImportDraftStatus.Approved), list.Count(x => x.Status == ImportDraftStatus.Pending), j.CreatedAt, j.CompletedAt);
        }).ToArray();
    }

    public async Task<ImportJobDetailDto> GetDetailAsync(Guid id)
    {
        var job = await _db.ImportJobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == id) ?? throw AppException.NotFound("عملية الاستيراد غير موجودة");
        var docs = await _db.ImportedDocuments.AsNoTracking().Include(d => d.Contents).Where(d => d.ImportJobId == id).OrderBy(d => d.CreatedAt).ToListAsync();
        var drafts = await _db.ImportDraftQuestions.AsNoTracking().Include(d => d.Options).Where(d => d.ImportJobId == id).OrderBy(d => d.Order).ToListAsync();
        var approvals = await _db.ImportApprovals.AsNoTracking().Where(a => a.ImportJobId == id).OrderByDescending(a => a.CreatedAt).ToListAsync();

        var actions = job.Status switch
        {
            ImportJobStatus.AwaitingQuestionApproval => new[] { "approve-drafts", "edit-drafts", "merge", "split", "advance" },
            ImportJobStatus.AwaitingCategoryApproval => new[] { "confirm-categories" },
            ImportJobStatus.AwaitingAnswerConfiguration => new[] { "edit-options", "confirm-answers" },
            ImportJobStatus.AwaitingFinalReview => new[] { "finalize" },
            ImportJobStatus.Failed => new[] { "resume" },
            ImportJobStatus.Completed => Array.Empty<string>(),
            _ => new[] { "wait", "resume" }
        };

        return new ImportJobDetailDto(job.Id, job.Title, job.Status.ToString(), job.StatusMessage, job.Error, job.TargetFormId, job.CreatedAt, job.CompletedAt,
            docs.Select(d => new ImportedDocumentDto(d.Id, d.OriginalName, d.MimeType, d.SizeBytes, d.Status, d.Error, d.PageCount,
                d.Contents.OrderBy(c => c.Order).Select(c => new ExtractedPreviewDto(c.Id, c.Location,
                    c.RawText.Length > 4000 ? c.RawText[..4000] + "…" : c.RawText, c.StructureJson)).ToArray())).ToArray(),
            drafts.Select(MapDraft).ToArray(),
            approvals.Select(a => new ImportApprovalDto(a.Id, a.Stage.ToString(), a.Decision, a.Notes, a.UserId, a.CreatedAt)).ToArray(),
            actions);
    }

    public static ImportDraftDto MapDraft(ImportDraftQuestion d) => new(
        d.Id, d.DocumentId, d.SourceLocation, d.OriginalText, d.RawQuestionText, d.CleanedText, d.Description,
        d.SuggestedType.ToString(), d.FinalType?.ToString(), d.SuggestedDifficulty.ToString(), d.FinalDifficulty?.ToString(),
        d.PrimaryCategoryId, d.SuggestedCategoryName, d.SuggestedCategoryId, d.SuggestedSubCategoryName, d.SuggestedSubCategoryId,
        QuizEvaluator.ParseStringArrayPublic(d.SuggestedTagsJson), QuizEvaluator.ParseStringArrayPublic(d.TagsJson),
        QuizEvaluator.ParseGuidArrayPublic(d.SecondaryCategoryIdsJson), d.Confidence, d.NeedsReview, d.ReviewReason, d.Status.ToString(),
        d.CategoryConfirmed, d.OptionsConfirmed, d.IsDuplicateCandidate, d.MergedIntoDraftId, d.AdminEdited, d.Order,
        d.Options.OrderBy(o => o.Order).Select(o => new ImportDraftOptionDto(o.Id, o.Text, o.IsCorrect, o.Score, o.Order, o.IsAiSuggested)).ToArray(),
        d.CreatedQuestionId, d.NumericAnswer, d.NumericTolerance);

    private async Task<ImportJob> LoadJobAsync(Guid id) =>
        await _db.ImportJobs.Include(j => j.DraftQuestions).ThenInclude(d => d.Options).FirstOrDefaultAsync(j => j.Id == id)
        ?? throw AppException.NotFound("عملية الاستيراد غير موجودة");

    public async Task ResumeAsync(Guid id)
    {
        var job = await _db.ImportJobs.FirstOrDefaultAsync(j => j.Id == id) ?? throw AppException.NotFound("عملية الاستيراد غير موجودة");
        if (job.Status == ImportJobStatus.Completed) throw AppException.BadRequest("العملية مكتملة بالفعل");
        if (job.Status is ImportJobStatus.AwaitingQuestionApproval or ImportJobStatus.AwaitingCategoryApproval or ImportJobStatus.AwaitingAnswerConfiguration or ImportJobStatus.AwaitingFinalReview)
            throw AppException.BadRequest("العملية بانتظار المراجعة البشرية ولا تحتاج إعادة معالجة");
        job.Error = null;
        job.StatusMessage = "إعادة تشغيل المعالجة";
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.Resumed", "ImportJob", job.Id.ToString(), "استئناف معالجة عملية استيراد");
        await _queue.EnqueueImportAsync(job.CompanyId, job.Id);
    }

    // ───────────── Draft editing ─────────────
    public async Task<ImportDraftDto> UpdateDraftAsync(Guid jobId, Guid draftId, ImportDraftUpdateRequest req)
    {
        var job = await LoadJobAsync(jobId);
        var draft = job.DraftQuestions.FirstOrDefault(d => d.Id == draftId) ?? throw AppException.NotFound("السؤال المستورد غير موجود");
        if (draft.Status == ImportDraftStatus.Merged) throw AppException.BadRequest("هذا السؤال مدموج في سؤال آخر");
        var stage = job.Status;
        if (stage is ImportJobStatus.Completed or ImportJobStatus.Failed || stage < ImportJobStatus.AwaitingQuestionApproval)
            throw AppException.BadRequest("لا يمكن تعديل المسودة في هذه المرحلة");

        if (req.CleanedText != null || req.Description != null || req.Type != null || req.Difficulty != null || req.NumericAnswer != null || req.NumericTolerance != null)
        {
            if (stage != ImportJobStatus.AwaitingQuestionApproval) throw AppException.BadRequest("تعديل نص السؤال متاح في مرحلة مراجعة الأسئلة فقط");
            if (req.CleanedText != null)
            {
                var text = req.CleanedText.Trim();
                if (text.Length < 5) throw AppException.BadRequest("نص السؤال قصير جدًا");
                draft.CleanedText = text;
            }
            if (req.Description != null) draft.Description = req.Description;
            if (req.Type != null)
            {
                if (!Enum.TryParse<QuestionType>(req.Type, true, out var qt)) throw AppException.BadRequest("نوع السؤال غير صالح");
                draft.FinalType = qt;
            }
            if (req.Difficulty != null)
            {
                if (!Enum.TryParse<Difficulty>(req.Difficulty, true, out var df)) throw AppException.BadRequest("مستوى الصعوبة غير صالح");
                draft.FinalDifficulty = df;
            }
            if (req.NumericAnswer != null) draft.NumericAnswer = req.NumericAnswer;
            if (req.NumericTolerance != null) draft.NumericTolerance = req.NumericTolerance;
        }

        if (req.PrimaryCategoryId != null || req.SecondaryCategoryIds != null || req.Tags != null)
        {
            if (stage is not (ImportJobStatus.AwaitingQuestionApproval or ImportJobStatus.AwaitingCategoryApproval))
                throw AppException.BadRequest("تعديل التصنيفات متاح في مراحل مراجعة الأسئلة والتصنيفات فقط");
            if (req.PrimaryCategoryId != null)
            {
                if (!await _db.Categories.AnyAsync(c => c.Id == req.PrimaryCategoryId)) throw AppException.BadRequest("التصنيف غير موجود");
                draft.PrimaryCategoryId = req.PrimaryCategoryId == Guid.Empty ? null : req.PrimaryCategoryId;
                if (draft.PrimaryCategoryId != null) draft.SuggestedCategoryId = draft.PrimaryCategoryId;
            }
            if (req.SecondaryCategoryIds != null)
            {
                var ids = req.SecondaryCategoryIds.Distinct().ToArray();
                if (ids.Length > 0 && await _db.Categories.CountAsync(c => ids.Contains(c.Id)) != ids.Length) throw AppException.BadRequest("أحد التصنيفات الفرعية غير موجود");
                draft.SecondaryCategoryIdsJson = JsonSerializer.Serialize(ids);
            }
            if (req.Tags != null) draft.TagsJson = JsonSerializer.Serialize(req.Tags.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct().ToArray());
        }

        if (req.Options != null)
        {
            if (stage is not (ImportJobStatus.AwaitingAnswerConfiguration or ImportJobStatus.AwaitingFinalReview))
                throw AppException.BadRequest("تكوين الخيارات متاح بعد اعتماد السؤال وتصنيفه فقط");
            if (draft.Status != ImportDraftStatus.Approved) throw AppException.BadRequest("وافق على السؤال أولًا قبل تكوين إجاباته");
            var clean = req.Options.Where(o => !string.IsNullOrWhiteSpace(o.Text)).ToList();
            _db.ImportDraftOptions.RemoveRange(draft.Options);
            draft.Options.Clear();
            var order = 0;
            foreach (var o in clean.OrderBy(o => o.Order))
            {
                var opt = new ImportDraftOption
                {
                    CompanyId = draft.CompanyId, DraftQuestionId = draft.Id, Text = o.Text.Trim(), IsCorrect = o.IsCorrect,
                    Score = Math.Max(0, o.Score), Order = order++, IsAiSuggested = false
                };
                _db.ImportDraftOptions.Add(opt);
                draft.Options.Add(opt);
            }
            draft.OptionsConfirmed = false;
        }

        draft.AdminEdited = true;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.DraftEdited", "ImportDraft", draft.Id.ToString(), $"تعديل مسودة سؤال: {draft.CleanedText[..Math.Min(60, draft.CleanedText.Length)]}");
        return MapDraft(draft);
    }

    // ───────────── Step 1: Question approval ─────────────
    public async Task ApproveDraftsAsync(Guid jobId, Guid[] draftIds, bool approve)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingQuestionApproval) throw AppException.BadRequest("الاعتماد متاح في مرحلة مراجعة الأسئلة فقط");
        foreach (var id in draftIds.Distinct())
        {
            var d = job.DraftQuestions.FirstOrDefault(x => x.Id == id) ?? throw AppException.NotFound("مسودة غير موجودة");
            if (d.Status == ImportDraftStatus.Merged) continue;
            if (approve && string.IsNullOrWhiteSpace(d.CleanedText)) throw AppException.BadRequest("لا يمكن اعتماد سؤال فارغ");
            d.Status = approve ? ImportDraftStatus.Approved : ImportDraftStatus.Rejected;
            d.ApprovedByUserId = CurrentUserId;
            d.ApprovedAt = DateTime.UtcNow;
            d.NeedsReview = !approve && d.NeedsReview;
        }
        await _db.SaveChangesAsync();
        await _audit.LogAsync(approve ? "Import.DraftsApproved" : "Import.DraftsRejected", "ImportJob", job.Id.ToString(),
            $"{(approve ? "اعتماد" : "رفض")} {draftIds.Distinct().Count()} سؤال مستورد");
    }

    private Guid? CurrentUserId { get; set; }
    public void SetUserId(Guid? userId) => CurrentUserId = userId;

    /// <summary>Step 1 → Step 2. Every draft must be resolved (approved/rejected/merged) first.</summary>
    public async Task<ImportJobDetailDto> AdvanceToCategoriesAsync(Guid jobId)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingQuestionApproval) throw AppException.BadRequest("الانتقال متاح من مرحلة مراجعة الأسئلة فقط");
        var pending = job.DraftQuestions.Where(d => d.Status == ImportDraftStatus.Pending).ToList();
        if (pending.Count > 0) throw AppException.BadRequest($"لديك {pending.Count} سؤالًا لم تتم مراجعته بعد");
        if (!job.DraftQuestions.Any(d => d.Status == ImportDraftStatus.Approved)) throw AppException.BadRequest("اعتمد سؤالًا واحدًا على الأقل للمتابعة");
        job.Status = ImportJobStatus.AwaitingCategoryApproval;
        job.StatusMessage = "بانتظار تأكيد التصنيفات";
        _db.ImportApprovals.Add(new ImportApproval { CompanyId = job.CompanyId, ImportJobId = job.Id, Stage = ImportApprovalStage.QuestionApproval, Decision = "Confirmed", UserId = CurrentUserId, Notes = $"معتمد: {job.DraftQuestions.Count(d => d.Status == ImportDraftStatus.Approved)}" });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.StageQuestionsConfirmed", "ImportJob", job.Id.ToString(), "تأكيد مرحلة مراجعة الأسئلة المستوردة");
        return await GetDetailAsync(jobId);
    }

    // ───────────── Step 2: Category confirmation ─────────────
    public async Task<ImportJobDetailDto> ConfirmCategoriesAsync(Guid jobId, ConfirmCategoriesRequest req)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingCategoryApproval) throw AppException.BadRequest("تأكيد التصنيفات متاح في مرحلة مراجعة التصنيفات فقط");
        var approved = job.DraftQuestions.Where(d => d.Status == ImportDraftStatus.Approved).ToList();
        if (approved.Count == 0) throw AppException.BadRequest("لا توجد أسئلة معتمدة");

        foreach (var item in req.Items ?? Array.Empty<CategoryAssignmentItem>())
        {
            var d = approved.FirstOrDefault(x => x.Id == item.DraftId) ?? throw AppException.BadRequest("مسودة غير صالحة في طلب التصنيف");
            if (item.PrimaryCategoryId != null)
            {
                if (!await _db.Categories.AnyAsync(c => c.Id == item.PrimaryCategoryId)) throw AppException.BadRequest("تصنيف غير موجود");
                d.PrimaryCategoryId = item.PrimaryCategoryId;
            }
            if (item.SecondaryCategoryIds != null)
            {
                var ids = item.SecondaryCategoryIds.Distinct().ToArray();
                if (ids.Length > 0 && await _db.Categories.CountAsync(c => ids.Contains(c.Id)) != ids.Length) throw AppException.BadRequest("تصنيف ثانوي غير موجود");
                d.SecondaryCategoryIdsJson = JsonSerializer.Serialize(ids);
            }
            if (item.Tags != null) d.TagsJson = JsonSerializer.Serialize(item.Tags.Select(t => t.Trim()).Where(t => t.Length > 0).Distinct().ToArray());
        }

        // Accept AI suggestion when the admin left it untouched (explicit opt-in via Accept-suggestion button sets PrimaryCategoryId on client).
        var missing = approved.Where(d => d.PrimaryCategoryId == null).ToList();
        if (missing.Count > 0)
            throw AppException.BadRequest($"حدد تصنيفًا رئيسيًا لجميع الأسئلة المعتمدة. ناقص: {missing.Count} سؤال");

        foreach (var d in approved)
        {
            d.CategoryConfirmed = true;
            d.NeedsReview = false;
            d.ReviewReason = null;
        }
        job.Status = ImportJobStatus.AwaitingAnswerConfiguration;
        job.StatusMessage = "بانتظار تكوين الإجابات";
        _db.ImportApprovals.Add(new ImportApproval { CompanyId = job.CompanyId, ImportJobId = job.Id, Stage = ImportApprovalStage.CategoryApproval, Decision = "Confirmed", UserId = CurrentUserId, Notes = $"تأكيد تصنيف {approved.Count} سؤال" });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.StageCategoriesConfirmed", "ImportJob", job.Id.ToString(), "تأكيد تصنيفات الأسئلة المستوردة");
        return await GetDetailAsync(jobId);
    }

    // ───────────── Step 3: Answer configuration confirmation ─────────────
    public async Task<ImportJobDetailDto> ConfirmAnswersAsync(Guid jobId)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingAnswerConfiguration) throw AppException.BadRequest("تأكيد الإجابات متاح في مرحلة تكوين الإجابات فقط");
        var approved = job.DraftQuestions.Where(d => d.Status == ImportDraftStatus.Approved).ToList();
        var errors = new List<string>();
        foreach (var d in approved)
        {
            var type = d.FinalType ?? d.SuggestedType;
            if (QuestionBankService.UsesOptions(type) && d.Options.Count < 2)
                errors.Add($"السؤال «{Short(d.CleanedText)}» يحتاج خيارين على الأقل");
            if (type is QuestionType.Matrix or QuestionType.MultiStatement && d.Options.Count < 2)
                errors.Add($"السؤال «{Short(d.CleanedText)}» يحتاج أعمدة/خيارات للمصفوفة");
            d.OptionsConfirmed = true;
        }
        if (errors.Count > 0) throw AppException.BadRequest(string.Join(" | ", errors.Take(5)));
        job.Status = ImportJobStatus.AwaitingFinalReview;
        job.StatusMessage = "جاهز للمراجعة النهائية";
        _db.ImportApprovals.Add(new ImportApproval { CompanyId = job.CompanyId, ImportJobId = job.Id, Stage = ImportApprovalStage.AnswerConfiguration, Decision = "Confirmed", UserId = CurrentUserId, Notes = $"تكوين إجابات {approved.Count} سؤال" });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.StageAnswersConfirmed", "ImportJob", job.Id.ToString(), "تأكيد تكوين إجابات الأسئلة المستوردة");
        return await GetDetailAsync(jobId);
    }

    private static string Short(string s) => s.Length <= 40 ? s : s[..40] + "…";

    // ───────────── Merge / Split ─────────────
    public async Task<ImportJobDetailDto> MergeDraftsAsync(Guid jobId, Guid draftId, Guid intoDraftId)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingQuestionApproval) throw AppException.BadRequest("الدمج متاح في مرحلة مراجعة الأسئلة فقط");
        if (draftId == intoDraftId) throw AppException.BadRequest("لا يمكن دمج السؤال في نفسه");
        var source = job.DraftQuestions.FirstOrDefault(d => d.Id == draftId) ?? throw AppException.NotFound("مسودة غير موجودة");
        var target = job.DraftQuestions.FirstOrDefault(d => d.Id == intoDraftId) ?? throw AppException.NotFound("المسودة الهدف غير موجودة");
        if (source.Status == ImportDraftStatus.Merged || target.Status == ImportDraftStatus.Merged) throw AppException.BadRequest("إحدى المسودتين مدموجة بالفعل");
        foreach (var opt in source.Options.Where(o => !target.Options.Any(t => string.Equals(t.Text, o.Text, StringComparison.OrdinalIgnoreCase))))
        {
            var merged = new ImportDraftOption
            {
                CompanyId = target.CompanyId, DraftQuestionId = target.Id, Text = opt.Text, IsCorrect = opt.IsCorrect,
                Score = opt.Score, Order = target.Options.Count, IsAiSuggested = opt.IsAiSuggested
            };
            _db.ImportDraftOptions.Add(merged);
            target.Options.Add(merged);
        }
        source.Status = ImportDraftStatus.Merged;
        source.MergedIntoDraftId = target.Id;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.DraftsMerged", "ImportJob", jobId.ToString(), "دمج سؤالين مستوردين مكررين");
        return await GetDetailAsync(jobId);
    }

    public async Task<ImportJobDetailDto> SplitDraftAsync(Guid jobId, Guid draftId, SplitDraftRequest req)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingQuestionApproval) throw AppException.BadRequest("التقسيم متاح في مرحلة مراجعة الأسئلة فقط");
        var source = job.DraftQuestions.FirstOrDefault(d => d.Id == draftId) ?? throw AppException.NotFound("مسودة غير موجودة");
        var text = (req.NewCleanedText ?? "").Trim();
        if (text.Length < 5) throw AppException.BadRequest("نص السؤال الجديد مطلوب");
        var maxOrder = job.DraftQuestions.Count == 0 ? 0 : job.DraftQuestions.Max(d => d.Order);
        var created = new ImportDraftQuestion
        {
            CompanyId = job.CompanyId, ImportJobId = job.Id, DocumentId = source.DocumentId, SourceLocation = source.SourceLocation,
            OriginalText = source.OriginalText, CleanedText = text, Description = req.NewDescription,
            SuggestedType = source.SuggestedType, SuggestedDifficulty = source.SuggestedDifficulty, Confidence = source.Confidence,
            NeedsReview = true, ReviewReason = "سؤال ناتج عن تقسيم — يحتاج مراجعة", Order = maxOrder + 1,
            PrimaryCategoryId = req.NewPrimaryCategoryId ?? source.SuggestedCategoryId, SuggestedCategoryId = req.NewPrimaryCategoryId ?? source.SuggestedCategoryId,
            SuggestedCategoryName = source.SuggestedCategoryName
        };
        _db.ImportDraftQuestions.Add(created);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.DraftSplit", "ImportJob", jobId.ToString(), "تقسيم سؤال مستورد إلى سؤالين");
        return await GetDetailAsync(jobId);
    }

    // ───────────── Step 4: Finalize ─────────────
    public async Task<FinalizeImportResultDto> FinalizeAsync(Guid jobId, FinalizeImportRequest req)
    {
        var job = await LoadJobAsync(jobId);
        if (job.Status != ImportJobStatus.AwaitingFinalReview) throw AppException.BadRequest("الاعتماد النهائي متاح في مرحلة المراجعة النهائية فقط");
        var approved = job.DraftQuestions.Where(d => d.Status == ImportDraftStatus.Approved).ToList();
        if (approved.Count == 0) throw AppException.BadRequest("لا توجد أسئلة معتمدة");
        if (approved.Any(d => !d.CategoryConfirmed)) throw AppException.BadRequest("يجب تأكيد تصنيف جميع الأسئلة أولًا");
        if (approved.Any(d => !d.OptionsConfirmed && QuestionBankService.UsesOptions(d.FinalType ?? d.SuggestedType)))
            throw AppException.BadRequest("يجب تأكيد تكوين إجابات جميع الأسئلة أولًا");

        FormType formType;
        if (req.FormId != null)
        {
            var targetForm = await _db.Forms.AsNoTracking().FirstOrDefaultAsync(f => f.Id == req.FormId) ?? throw AppException.BadRequest("النموذج الهدف غير موجود");
            formType = targetForm.Type;
        }
        else if (!string.IsNullOrWhiteSpace(req.FormType) && Enum.TryParse<FormType>(req.FormType, true, out var ft)) formType = ft;
        else formType = FormType.Survey;

        var createdQ = new List<QuestionDto>();
        foreach (var d in approved)
        {
            var type = d.FinalType ?? d.SuggestedType;
            var difficulty = d.FinalDifficulty ?? d.SuggestedDifficulty;
            var tags = QuizEvaluator.ParseStringArrayPublic(d.TagsJson);
            if (tags.Length == 0) tags = QuizEvaluator.ParseStringArrayPublic(d.SuggestedTagsJson);
            var secondary = QuizEvaluator.ParseGuidArrayPublic(d.SecondaryCategoryIdsJson);
            var options = d.Options.OrderBy(o => o.Order).Select(o => new OptionRequest(null, o.Text, null, null, o.Score, o.IsCorrect, false, null)).ToArray();

            var upsert = new QuestionUpsertRequest(d.CleanedText, d.Description, null, null, null, type.ToString(), difficulty.ToString(), null, true,
                d.PrimaryCategoryId, secondary, tags, options, Array.Empty<MatrixRowRequest>(),
                d.NumericAnswer, d.NumericTolerance, null, type == QuestionType.LinearScale ? 1 : null, type == QuestionType.LinearScale ? 5 : null, null, null);

            try
            {
                var created = await _questions.CreateAsync(formType, upsert, d.DocumentId, isAiGenerated: true, isApproved: true);
                d.CreatedQuestionId = created.Id;
                createdQ.Add(created);
            }
            catch (AppException ex)
            {
                throw AppException.BadRequest($"السؤال «{Short(d.CleanedText)}»: {ex.Message}");
            }
        }

        Guid? formId = req.FormId;
        if (req.FormId != null)
        {
            var versions = await _db.QuestionVersions.Where(v => createdQ.Select(q => q.CurrentVersionId!.Value).Contains(v.Id)).ToListAsync();
            await _forms.AppendQuestionsAsync(req.FormId.Value, versions);
        }
        else if (req.SaveToBank && !string.IsNullOrWhiteSpace(req.FormTitle))
        {
            var form = await _forms.CreateAsync(req.FormTitle!, formType.ToString(), "تم إنشاؤه من الاستيراد الذكي");
            var versions = await _db.QuestionVersions.Where(v => createdQ.Select(q => q.CurrentVersionId!.Value).Contains(v.Id)).ToListAsync();
            await _forms.AppendQuestionsAsync(form.Id, versions);
            formId = form.Id;
        }

        job.Status = ImportJobStatus.Completed;
        job.StatusMessage = $"تم إنشاء {createdQ.Count} سؤال في بنك الأسئلة";
        job.CompletedAt = DateTime.UtcNow;
        job.TargetFormId = formId;
        _db.ImportApprovals.Add(new ImportApproval { CompanyId = job.CompanyId, ImportJobId = job.Id, Stage = ImportApprovalStage.FinalReview, Decision = "Confirmed", UserId = CurrentUserId, Notes = $"إنشاء {createdQ.Count} سؤال" });
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Import.Completed", "ImportJob", job.Id.ToString(), $"اعتماد نهائي وإنشاء {createdQ.Count} سؤال من الاستيراد", new { formId });
        await _realtime.NotifyImportProgressAsync(job.CompanyId, job.Id, job.Status.ToString(), job.StatusMessage);
        return new FinalizeImportResultDto(createdQ.Count, formId, "تم حفظ الأسئلة المعتمدة في بنك الأسئلة" + (formId != null ? " وإضافتها إلى النموذج" : ""));
    }

    // ───────────── AI settings ─────────────
    public async Task<AiSettingsDto> GetAiSettingsAsync(Guid companyId)
    {
        var config = await _db.AiProviderConfigs.AsNoTracking().FirstOrDefaultAsync(c => c.CompanyId == companyId)
                     ?? await _db.AiProviderConfigs.AsNoTracking().FirstOrDefaultAsync(c => c.CompanyId == null);
        return new AiSettingsDto(config?.Provider ?? "none", config?.BaseUrl, config?.Model, !string.IsNullOrWhiteSpace(config?.ApiKeyProtected),
            config?.Temperature ?? 0.1m, config?.MaxTokens ?? 4000, config?.TimeoutSeconds ?? 60, config?.MaxRetries ?? 2, config?.IsEnabled ?? true);
    }

    public async Task<AiSettingsDto> UpdateAiSettingsAsync(Guid companyId, AiSettingsUpdateRequest req, string? protectedKey)
    {
        if (req.Provider != "none" && req.Provider != "openai-compatible") throw AppException.BadRequest("مزود الذكاء الاصطناعي غير مدعوم");
        var config = await _db.AiProviderConfigs.FirstOrDefaultAsync(c => c.CompanyId == companyId);
        if (config == null)
        {
            config = new AiProviderConfig { CompanyId = companyId };
            _db.AiProviderConfigs.Add(config);
        }
        config.Provider = req.Provider;
        config.BaseUrl = string.IsNullOrWhiteSpace(req.BaseUrl) ? null : req.BaseUrl.Trim();
        config.Model = string.IsNullOrWhiteSpace(req.Model) ? null : req.Model.Trim();
        if (protectedKey != null) config.ApiKeyProtected = protectedKey;
        config.Temperature = Math.Clamp(req.Temperature, 0m, 1m);
        config.MaxTokens = Math.Clamp(req.MaxTokens, 200, 32000);
        config.TimeoutSeconds = Math.Clamp(req.TimeoutSeconds, 10, 180);
        config.MaxRetries = Math.Clamp(req.MaxRetries, 0, 5);
        config.IsEnabled = req.IsEnabled;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Settings.AiUpdated", "AiProviderConfig", config.Id.ToString(), "تحديث إعدادات مزود الذكاء الاصطناعي", new { req.Provider, req.Model, req.BaseUrl, keyChanged = protectedKey != null });
        return await GetAiSettingsAsync(companyId);
    }
}
