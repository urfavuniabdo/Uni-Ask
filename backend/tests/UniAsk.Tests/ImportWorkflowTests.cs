using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Dtos;
using UniAsk.Domain;

namespace UniAsk.Tests;

/// <summary>AI import pipeline: extraction → 4 human approval stages → finalize. Nothing is auto-published.</summary>
public class ImportWorkflowTests
{
    private const string SampleDocument =
        "1. ما هي عاصمة مصر؟\nأ) القاهرة\nب) الإسكندرية\nج) أسوان\nالإجابة الصحيحة: أ\n" +
        "2. كم عدد أيام الأسبوع؟\nأ) خمسة\nب) سبعة\nج) عشرة\n";

    private static async Task<(TestApp app, Guid company, string admin, Guid categoryId)> SetupAsync()
    {
        var app = await new TestApp().InitAsync();
        var company = await app.CreateCompanyAsync("شركة الاستيراد", "IMP");
        var admin = await app.CreateUserTokenAsync(company, "admin@imp.test");
        var category = await app.SendAsync(admin, company, HttpMethod.Post, "/api/categories",
            new CategoryUpsertRequest("عام", null, null, "#2563eb", null, 1m, 1, true, null));
        return (app, company, admin, category.GetProperty("id").GetGuid());
    }

    private static async Task<JsonElement> UploadAndProcessAsync(TestApp app, Guid company, string admin, string title)
    {
        var upload = await app.UploadAsync(admin, company, "/api/imports", title, "questions.txt", SampleDocument);
        var jobId = upload.GetProperty("id").GetGuid();
        Assert.Equal("Uploaded", upload.GetProperty("status").GetString());
        await app.ProcessImportAsync(company, jobId);
        return await app.SendAsync(admin, company, HttpMethod.Get, $"/api/imports/{jobId}");
    }

    [Fact]
    public async Task Import_HumanApproval_IsRequiredAtEveryStage_AndFinalizeNeverPublishes()
    {
        var (app, company, admin, categoryId) = await SetupAsync();
        using var lease = app;

        var job = await UploadAndProcessAsync(app, company, admin, "استيراد اختبار");
        var jobId = job.GetProperty("id").GetGuid();
        Assert.Equal("AwaitingQuestionApproval", job.GetProperty("status").GetString());
        Assert.Equal(1, job.GetProperty("documents").GetArrayLength());

        var drafts = job.GetProperty("drafts").EnumerateArray().ToList();
        Assert.Equal(2, drafts.Count);
        Assert.All(drafts, d => Assert.Equal("Pending", d.GetProperty("status").GetString()));
        Assert.All(drafts, d => Assert.Equal(3, d.GetProperty("options").GetArrayLength()));
        Assert.Equal(0, job.GetProperty("approvals").GetArrayLength());

        var d1 = drafts[0].GetProperty("id").GetGuid();
        var d2 = drafts[1].GetProperty("id").GetGuid();

        // Stage gates: cannot skip any approval stage.
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/finalize",
            new FinalizeImportRequest(true, null, "نموذج", "Survey"), expected: 400);
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-categories",
            new ConfirmCategoriesRequest(Array.Empty<CategoryAssignmentItem>()), expected: 400);
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-answers", null, expected: 400);
        var pendingBlock = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/advance", null, expected: 400);
        Assert.Contains("لم تتم مراجعته", pendingBlock.GetProperty("message").GetString());

        // Stage 1 — question review: one approved, one rejected.
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d1}/approve", null);
        var afterReject = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d2}/reject", null);
        Assert.Equal("Rejected", afterReject.GetProperty("drafts").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == d2).GetProperty("status").GetString());
        var advanced = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/advance", null);
        Assert.Equal("AwaitingCategoryApproval", advanced.GetProperty("status").GetString());

        // Stage 2 — category confirmation is mandatory for every approved question.
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-categories",
            new ConfirmCategoriesRequest(Array.Empty<CategoryAssignmentItem>()), expected: 400);
        var confirmedCats = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-categories",
            new ConfirmCategoriesRequest(new[] { new CategoryAssignmentItem(d1, categoryId, Array.Empty<Guid>(), new[] { "عام" }) }));
        Assert.Equal("AwaitingAnswerConfiguration", confirmedCats.GetProperty("status").GetString());

        // Stage 3 — answer configuration.
        var confirmedAnswers = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-answers", null);
        Assert.Equal("AwaitingFinalReview", confirmedAnswers.GetProperty("status").GetString());
        Assert.Equal(3, confirmedAnswers.GetProperty("approvals").GetArrayLength());

        // Stage 4 — final review creates bank questions and a DRAFT form (never auto-published).
        var finalized = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/finalize",
            new FinalizeImportRequest(true, null, "نموذج من الاستيراد", "Survey", true));
        Assert.Equal(1, finalized.GetProperty("createdQuestions").GetInt32());
        var formId = finalized.GetProperty("formId").GetGuid();

        var detail = await app.SendAsync(admin, company, HttpMethod.Get, $"/api/imports/{jobId}");
        Assert.Equal("Completed", detail.GetProperty("status").GetString());
        Assert.Equal(4, detail.GetProperty("approvals").GetArrayLength());
        var approvedDraft = detail.GetProperty("drafts").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == d1);
        Assert.Equal("Approved", approvedDraft.GetProperty("status").GetString());
        Assert.NotEqual(Guid.Empty, approvedDraft.GetProperty("createdQuestionId").GetGuid());

        // The created form is a draft and is not reachable by public link.
        var builder = await app.BuilderAsync(admin, company, formId);
        Assert.Equal("Draft", builder.GetProperty("status").GetString());
        Assert.Equal("نموذج من الاستيراد", builder.GetProperty("title").GetString());
        Assert.Equal(1, builder.GetProperty("questions").GetArrayLength());
        var createdQuestion = builder.GetProperty("questions")[0];
        Assert.Equal("ما هي عاصمة مصر؟", createdQuestion.GetProperty("title").GetString());
        Assert.Equal(categoryId, createdQuestion.GetProperty("primaryCategoryId").GetGuid());
        // A draft has no published version, so its public link is not available at all.
        var publicToken = builder.GetProperty("publicToken").GetString()!;
        await app.PublicFormAsync(publicToken, expected: 404);

        // The bank contains the imported question, versioned and marked as AI-generated + approved.
        var db = await app.WithTenantDbAsync(company, async d =>
        {
            var questions = await d.Questions.IgnoreQueryFilters().Where(q => q.CompanyId == company).ToListAsync();
            var versions = await d.QuestionVersions.IgnoreQueryFilters().Where(v => v.CompanyId == company).ToListAsync();
            var form = await d.Forms.IgnoreQueryFilters().SingleAsync(f => f.Id == formId);
            return (questions, versions, formStatus: form.Status, form.CurrentVersionId);
        });
        var aiVersions = db.versions.Where(v => v.IsAiGenerated).ToList();
        Assert.Single(aiVersions);
        Assert.True(aiVersions[0].IsApproved);
        Assert.Contains(db.questions, q => q.Id == aiVersions[0].QuestionId);
        Assert.Equal(FormStatus.Draft, db.formStatus);
        Assert.Null(db.CurrentVersionId);
    }

    [Fact]
    public async Task Import_EditDraft_And_MergeSplit_WorkOnlyDuringReviewStages()
    {
        var (app, company, admin, categoryId) = await SetupAsync();
        using var lease = app;
        var job = await UploadAndProcessAsync(app, company, admin, "استيراد تعديل");
        var jobId = job.GetProperty("id").GetGuid();
        var drafts = job.GetProperty("drafts").EnumerateArray().ToList();
        var d1 = drafts[0].GetProperty("id").GetGuid();
        var d2 = drafts[1].GetProperty("id").GetGuid();

        // Edit question text during question review.
        var edited = await app.SendAsync(admin, company, HttpMethod.Put, $"/api/imports/{jobId}/drafts/{d1}",
            new ImportDraftUpdateRequest("ما هي عاصمة جمهورية مصر العربية؟", null, null, "Medium", null, null, null, null, null));
        Assert.Equal("ما هي عاصمة جمهورية مصر العربية؟", edited.GetProperty("cleanedText").GetString());
        Assert.True(edited.GetProperty("adminEdited").GetBoolean());

        // Options cannot be edited before approval and category confirmation.
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/imports/{jobId}/drafts/{d1}",
            new ImportDraftUpdateRequest(null, null, null, null, null, null, null, new[] { new ImportDraftOptionRequest(null, "خيار", true, 1, 0) }, null), expected: 400);

        // Split creates a new pending draft; merge folds a draft into another.
        var split = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d2}/split",
            new SplitDraftRequest("كم عدد أيام الأسبوع في التقويم الميلادي؟", null, categoryId));
        Assert.Equal(3, split.GetProperty("drafts").GetArrayLength());
        var merged = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d2}/merge",
            new MergeDraftsRequest(d1));
        Assert.Equal("Merged", merged.GetProperty("drafts").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == d2).GetProperty("status").GetString());
        var mergedDraft = merged.GetProperty("drafts").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == d2);
        Assert.Equal(d1, mergedDraft.GetProperty("mergedIntoDraftId").GetGuid());

        // Resolve remaining pending drafts (the split one) then approve d1 and advance.
        var splitDraftId = merged.GetProperty("drafts").EnumerateArray()
            .First(d => d.GetProperty("status").GetString() == "Pending" && d.GetProperty("id").GetGuid() != d1).GetProperty("id").GetGuid();
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{splitDraftId}/reject", null);
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d1}/approve", null);
        var advanced = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/advance", null);
        Assert.Equal("AwaitingCategoryApproval", advanced.GetProperty("status").GetString());

        // Question text edits are not allowed after leaving the question review stage.
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/imports/{jobId}/drafts/{d1}",
            new ImportDraftUpdateRequest("نص جديد بعد المرحلة", null, null, null, null, null, null, null, null), expected: 400);
        // Category can still be set during the category stage.
        var catUpdate = await app.SendAsync(admin, company, HttpMethod.Put, $"/api/imports/{jobId}/drafts/{d1}",
            new ImportDraftUpdateRequest(null, null, null, null, categoryId, Array.Empty<Guid>(), new[] { "عام" }, null, null));
        Assert.Equal(categoryId, catUpdate.GetProperty("primaryCategoryId").GetGuid());
    }

    [Fact]
    public async Task Import_RejectedDrafts_AreNotSavedToBank()
    {
        var (app, company, admin, categoryId) = await SetupAsync();
        using var lease = app;
        var job = await UploadAndProcessAsync(app, company, admin, "استيراد رفض");
        var jobId = job.GetProperty("id").GetGuid();
        var drafts = job.GetProperty("drafts").EnumerateArray().ToList();
        var d1 = drafts[0].GetProperty("id").GetGuid();
        var d2 = drafts[1].GetProperty("id").GetGuid();

        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d1}/reject", null);
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{d2}/approve", null);
        // Advance requires at least one approved draft.
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/advance", null);
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-categories",
            new ConfirmCategoriesRequest(new[] { new CategoryAssignmentItem(d2, categoryId, Array.Empty<Guid>(), new[] { "عام" }) }));
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/confirm-answers", null);
        var finalized = await app.SendAsync(admin, company, HttpMethod.Post, $"/api/imports/{jobId}/finalize",
            new FinalizeImportRequest(true, null, null, "Survey"));
        Assert.Equal(1, finalized.GetProperty("createdQuestions").GetInt32());
        Assert.Equal(System.Text.Json.JsonValueKind.Null, finalized.GetProperty("formId").ValueKind);

        var titles = await app.WithTenantDbAsync(company, d =>
            d.QuestionVersions.IgnoreQueryFilters().Where(v => v.CompanyId == company && v.IsAiGenerated).Select(v => v.Title).ToListAsync());
        Assert.Single(titles);
        Assert.Contains("كم عدد أيام الأسبوع؟", titles);
        Assert.DoesNotContain("ما هي عاصمة مصر؟", titles);
    }

    [Fact]
    public async Task Import_JobsAndDrafts_CannotBeReadOrChangedByAnotherTenant()
    {
        var (app, company, admin, _) = await SetupAsync();
        using var lease = app;
        var job = await UploadAndProcessAsync(app, company, admin, "استيراد معزول");
        var jobId = job.GetProperty("id").GetGuid();
        var draftId = job.GetProperty("drafts")[0].GetProperty("id").GetGuid();

        var otherCompany = await app.CreateCompanyAsync("شركة أخرى", "OTH");
        var otherAdmin = await app.CreateUserTokenAsync(otherCompany, "admin@oth.test");

        await app.SendAsync(otherAdmin, otherCompany, HttpMethod.Get, $"/api/imports/{jobId}", null, expected: 404);
        var otherList = await app.SendAsync(otherAdmin, otherCompany, HttpMethod.Get, "/api/imports");
        Assert.Equal(0, otherList.GetArrayLength());
        await app.SendAsync(otherAdmin, otherCompany, HttpMethod.Put, $"/api/imports/{jobId}/drafts/{draftId}",
            new ImportDraftUpdateRequest("تعديل من شركة أخرى", null, null, null, null, null, null, null, null), expected: 404);
        await app.SendAsync(otherAdmin, otherCompany, HttpMethod.Post, $"/api/imports/{jobId}/drafts/{draftId}/approve", null, expected: 404);
        await app.SendAsync(otherAdmin, otherCompany, HttpMethod.Post, $"/api/imports/{jobId}/advance", null, expected: 404);

        var stillThere = await app.SendAsync(admin, company, HttpMethod.Get, $"/api/imports/{jobId}");
        Assert.Equal("AwaitingQuestionApproval", stillThere.GetProperty("status").GetString());
        var originalDraft = stillThere.GetProperty("drafts").EnumerateArray().Single(d => d.GetProperty("id").GetGuid() == draftId);
        Assert.Equal("Pending", originalDraft.GetProperty("status").GetString());
        Assert.False(originalDraft.GetProperty("adminEdited").GetBoolean());
    }
}
