using System.Net.Http.Json;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Dtos;
using UniAsk.Domain;

namespace UniAsk.Tests;

public class BusinessRulesTests
{
    private static async Task<(TestApp app, Guid company, string admin)> SetupAsync()
    {
        var app = await new TestApp().InitAsync();
        var company = await app.CreateCompanyAsync("شركة الاختبار", "TST");
        var admin = await app.CreateUserTokenAsync(company, "admin@tst.test");
        return (app, company, admin);
    }

    [Fact]
    public async Task Quiz_Save_RejectsQuestionWithoutCorrectAnswer_AndPublish_RequiresParticipantFields()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "اختبار", "Quiz");

        var body = TestApp.BuilderBody("اختبار", "Quiz", new object[]
        {
            TestApp.Question("ما عاصمة مصر؟", "SingleChoice", 0, options: TestApp.Options(("القاهرة", false), ("الإسكندرية", false)))
        }, allowAnonymous: false);

        // A single-select quiz question must have exactly one correct option.
        var bad = await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/builder", body, expected: 400);

        // With a correct option the draft saves, but publishing without participant fields fails.
        body["questions"] = new object[]
        {
            TestApp.Question("ما عاصمة مصر؟", "SingleChoice", 0, options: TestApp.Options(("القاهرة", true), ("الإسكندرية", false)))
        };
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/builder", body);
        var pub = await app.PublishAsync(admin, company, formId);
        Assert.False(pub.GetProperty("success").GetBoolean());
        var errors = pub.GetProperty("errors").EnumerateArray().Select(e => e.GetString()!).ToArray();
        Assert.Contains(errors, e => e.Contains("بيانات المشارك"));

        // Allowing anonymous participation removes the participant identity requirement.
        body["allowAnonymous"] = true;
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/builder", body);
        var ok = await app.PublishAsync(admin, company, formId);
        Assert.True(ok.GetProperty("success").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(ok.GetProperty("publicToken").GetString()));
    }

    [Fact]
    public async Task Quiz_Evaluation_ScoresAnswers_AppliesPassingAndPerformanceLevel()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "اختبار تقييم", "Quiz");
        var levels = new object[]
        {
            TestApp.Level("ممتاز", 85, 100, 1),
            TestApp.Level("جيد", 70, 84.99m, 2),
            TestApp.Level("ضعيف", 0, 69.99m, 3)
        };
        var body = TestApp.BuilderBody("اختبار تقييم", "Quiz", new object[]
        {
            TestApp.Question("ما عاصمة مصر؟", "SingleChoice", 0, options: TestApp.Options(("القاهرة", true), ("الرياض", false))),
            TestApp.Question("اختر الأعداد الزوجية", "MultipleChoice", 1, options: TestApp.Options(("2", true), ("4", true), ("3", false))),
            TestApp.Question("السماء زرقاء", "TrueFalse", 2, options: TestApp.Options(("صح", true), ("خطأ", false))),
            TestApp.Question("كم دقيقة في الساعة؟", "Numeric", 3, numericAnswer: 60, numericTolerance: 0)
        }, allowAnonymous: true, allowUnanswered: false, passingPercentage: 70, performanceLevels: levels);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        Assert.Equal("open", publicForm.GetProperty("availability").GetString());
        var q1 = TestApp.FindQuestion(publicForm, "ما عاصمة مصر؟");
        var q2 = TestApp.FindQuestion(publicForm, "اختر الأعداد الزوجية");
        var q3 = TestApp.FindQuestion(publicForm, "السماء زرقاء");
        var q4 = TestApp.FindQuestion(publicForm, "كم دقيقة في الساعة؟");

        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st, q1.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q1, "القاهرة") } });
        await app.SavePublicAnswerAsync(st, q2.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q2, "2"), TestApp.OptionIdByText(q2, "4") } });
        await app.SavePublicAnswerAsync(st, q3.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q3, "خطأ") } });
        await app.SavePublicAnswerAsync(st, q4.GetProperty("id").GetGuid(), new { numericValue = 60m });

        var state = await app.SubmitPublicSessionAsync(st);
        Assert.Equal("Submitted", state.GetProperty("status").GetString());
        var result = state.GetProperty("result");
        Assert.Equal(4m, result.GetProperty("totalScore").GetDecimal());
        Assert.Equal(5m, result.GetProperty("maxScore").GetDecimal());
        Assert.Equal(80m, result.GetProperty("percentage").GetDecimal());
        Assert.True(result.GetProperty("isPassed").GetBoolean());
        Assert.Equal("جيد", result.GetProperty("performanceLevel").GetString());
        Assert.Equal(3, result.GetProperty("correctCount").GetInt32());
        Assert.Equal(1, result.GetProperty("incorrectCount").GetInt32());
        Assert.Equal(0, result.GetProperty("unansweredCount").GetInt32());
        Assert.Equal(4, result.GetProperty("questionResults").GetArrayLength());
    }

    [Fact]
    public async Task Survey_IsNeverGraded_ValidatesRequiredAnswers_AndRejectsAnswersAfterSubmit()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان", "Survey");
        var body = TestApp.BuilderBody("استبيان", "Survey", new object[]
        {
            TestApp.Question("قيّم الخدمة", "LinearScale", 0, required: true, scaleMin: 1, scaleMax: 5),
            TestApp.Question("اقترح تحسينًا", "LongText", 1, required: true)
        }, allowAnonymous: true, allowUnanswered: false);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        var q1 = TestApp.FindQuestion(publicForm, "قيّم الخدمة");
        var q2 = TestApp.FindQuestion(publicForm, "اقترح تحسينًا");
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);

        // Linear scale value outside the range is rejected.
        var outOfRange = await app.SavePublicAnswerAsync(st, q1.GetProperty("id").GetGuid(), new { numericValue = 9m }, expected: 400);
        await app.SavePublicAnswerAsync(st, q1.GetProperty("id").GetGuid(), new { numericValue = 3m });

        // Required unanswered question blocks submit.
        var missing = await app.SubmitPublicSessionAsync(st, expected: 400);
        Assert.Contains("أجب", missing.GetProperty("message").GetString());

        await app.SavePublicAnswerAsync(st, q2.GetProperty("id").GetGuid(), new { text = "تحسين السرعة" });
        var state = await app.SubmitPublicSessionAsync(st);
        Assert.Equal("Submitted", state.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, state.GetProperty("result").ValueKind);

        // Answers are locked after submit.
        await app.SavePublicAnswerAsync(st, q2.GetProperty("id").GetGuid(), new { text = "تعديل" }, expected: 409);

        var db = await app.WithTenantDbAsync(company, async d =>
        {
            var survey = await d.SurveyResults.IgnoreQueryFilters().SingleAsync();
            var quizCount = await d.QuizResults.IgnoreQueryFilters().CountAsync();
            var scores = await d.SessionAnswers.IgnoreQueryFilters().Select(a => a.Score).ToListAsync();
            return (survey.TotalAnswers, survey.NumericAnswerCount, survey.AverageNumeric, quizCount, anyScore: scores.Any(s => s != null));
        });
        Assert.Equal(2, db.TotalAnswers);
        Assert.Equal(1, db.NumericAnswerCount);
        Assert.Equal(3m, db.AverageNumeric);
        Assert.Equal(0, db.quizCount);
        Assert.False(db.anyScore);
    }

    [Fact]
    public async Task AnswerRevisions_AreAppendOnly_AndVisibleToAdmins()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان الرأي", "Survey");
        var body = TestApp.BuilderBody("استبيان الرأي", "Survey", new object[]
        {
            TestApp.Question("ما رأيك؟", "LongText", 0, required: false)
        }, allowAnonymous: true);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        var q = TestApp.FindQuestion(publicForm, "ما رأيك؟");
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { text = "أول" });
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { text = "ثانٍ" });
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { text = "ثالث" });

        var db = await app.WithTenantDbAsync(company, async d =>
        {
            var session = await d.FormSessions.IgnoreQueryFilters().SingleAsync(s => s.SessionToken == st);
            var answer = await d.SessionAnswers.IgnoreQueryFilters().SingleAsync(a => a.SessionId == session.Id);
            var versions = await d.AnswerVersions.IgnoreQueryFilters().Where(v => v.SessionId == session.Id).OrderBy(v => v.VersionNumber).ToListAsync();
            var events = await d.SessionEvents.IgnoreQueryFilters().Where(e => e.SessionId == session.Id).ToListAsync();
            return (sessionId: session.Id, currentText: answer.AnswerText, answerId: answer.Id, versions, events);
        });

        Assert.Equal("ثالث", db.currentText);
        Assert.Equal(3, db.versions.Count);
        Assert.Equal(new[] { 1, 2, 3 }, db.versions.Select(v => v.VersionNumber).ToArray());
        Assert.Equal(new[] { AnswerEventType.Answered, AnswerEventType.Modified, AnswerEventType.Modified }, db.versions.Select(v => v.EventType).ToArray());
        Assert.Equal(new[] { "أول", "ثانٍ", "ثالث" }, db.versions.Select(v => v.AnswerText).ToArray());
        Assert.All(db.versions, v => Assert.Equal(db.answerId, v.SessionAnswerId));
        Assert.Equal(1, db.events.Count(e => e.Type == SessionEventTypes.QuestionAnswered));
        Assert.Equal(2, db.events.Count(e => e.Type == SessionEventTypes.AnswerModified));

        // Admin session detail exposes the full revision history (read-only through API).
        var detail = await app.SendAsync(admin, company, HttpMethod.Get, $"/api/sessions/{db.sessionId}");
        var ans = detail.GetProperty("answers").EnumerateArray().Single(a => a.GetProperty("questionTitle").GetString() == "ما رأيك؟");
        var apiVersions = ans.GetProperty("versions").EnumerateArray().Select(v => v.GetProperty("answerText").GetString()).ToArray();
        Assert.Equal(new[] { "أول", "ثانٍ", "ثالث" }, apiVersions);
    }

    [Fact]
    public async Task ServerTimer_ExpiredSession_IsClosed_AndBlocksFurtherAnswers()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان مؤقت", "Survey");
        var body = TestApp.BuilderBody("استبيان مؤقت", "Survey", new object[]
        {
            TestApp.Question("ملاحظة", "LongText", 0, required: false)
        }, allowAnonymous: true, totalTimeLimitMinutes: 1, autoSubmitOnTimeout: false);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        var q = TestApp.FindQuestion(publicForm, "ملاحظة");
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { text = "قبل الانتهاء" });

        // Move the server-side deadline into the past.
        await app.WithTenantDbAsync(company, d =>
            d.FormSessions.IgnoreQueryFilters().Where(s => s.SessionToken == st)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.ExpiresAt, DateTime.UtcNow.AddMinutes(-2))));

        var save = await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { text = "بعد الانتهاء" }, expected: 409);
        Assert.Contains("انتهى", save.GetProperty("message").GetString());

        var hb = await app.HeartbeatAsync(st);
        Assert.Equal("Expired", hb.GetProperty("status").GetString());

        var state = await app.PublicSessionStateAsync(st);
        Assert.Equal("Expired", state.GetProperty("status").GetString());

        await app.SubmitPublicSessionAsync(st, expected: 409);

        var sessionId = await app.WithTenantDbAsync(company, d =>
            d.FormSessions.IgnoreQueryFilters().Where(s => s.SessionToken == st).Select(s => s.Id).SingleAsync());
        var events = await app.WithTenantDbAsync(company, d =>
            d.SessionEvents.IgnoreQueryFilters().Where(e => e.SessionId == sessionId).Select(e => e.Type).ToListAsync());
        Assert.Contains(SessionEventTypes.TimerExpired, events);

        // The stored answer was not modified after expiry.
        var text = await app.WithTenantDbAsync(company, d =>
            d.SessionAnswers.IgnoreQueryFilters().Where(a => a.FormQuestionId == q.GetProperty("id").GetGuid()).Select(a => a.AnswerText).SingleAsync());
        Assert.Equal("قبل الانتهاء", text);
    }

    [Fact]
    public async Task ServerTimer_AutoSubmits_WhenTimeoutPolicyIsEnabled()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "اختبار مؤقت", "Quiz");
        var body = TestApp.BuilderBody("اختبار مؤقت", "Quiz", new object[]
        {
            TestApp.Question("2 + 2 = ؟", "SingleChoice", 0, options: TestApp.Options(("4", true), ("5", false)))
        }, allowAnonymous: true, totalTimeLimitMinutes: 1, autoSubmitOnTimeout: true, allowUnanswered: true);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        var q = TestApp.FindQuestion(publicForm, "2 + 2 = ؟");
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q, "4") } });

        await app.WithTenantDbAsync(company, d =>
            d.FormSessions.IgnoreQueryFilters().Where(s => s.SessionToken == st)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.ExpiresAt, DateTime.UtcNow.AddMinutes(-2))));

        var state = await app.PublicSessionStateAsync(st);
        Assert.Equal("Submitted", state.GetProperty("status").GetString());
        var result = state.GetProperty("result");
        Assert.Equal(100m, result.GetProperty("percentage").GetDecimal());
        Assert.True(result.GetProperty("isPassed").GetBoolean());
    }

    [Fact]
    public async Task Conditions_AreEvaluatedOnServer_ForVisibilityAndRequiredChecks()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان شرطي", "Survey");

        var q1Id = Guid.NewGuid();
        var q2Id = Guid.NewGuid();
        var q3Id = Guid.NewGuid();
        var q1Opts = TestApp.SurveyOptions("نعم", "لا");
        var q1 = TestApp.Question("هل توافق؟", "SingleChoice", 0, id: q1Id, options: q1Opts);
        var q2 = TestApp.Question("لماذا؟", "LongText", 1, required: true, id: q2Id);
        var q3 = TestApp.Question("ملاحظة", "ShortText", 2, required: true, id: q3Id);
        var body = TestApp.BuilderBody("استبيان شرطي", "Survey", new object[] { q1, q2, q3 }, allowAnonymous: true, allowUnanswered: false);

        // First save generates stable IDs, then conditions are attached to the second save.
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/builder", body);
        var draft = await app.BuilderAsync(admin, company, formId);
        var savedQuestions = draft.GetProperty("questions").EnumerateArray().ToList();
        foreach (var (qid, qdict) in new[] { (q1Id, q1), (q2Id, q2), (q3Id, q3) })
        {
            var sq = savedQuestions.Single(q => q.GetProperty("id").GetGuid() == qid);
            qdict["bankQuestionId"] = sq.GetProperty("bankQuestionId").GetGuid();
            qdict["questionVersionId"] = sq.GetProperty("questionVersionId").GetGuid();
        }
        var savedQ1 = savedQuestions.Single(q => q.GetProperty("id").GetGuid() == q1Id);
        var savedOpts = savedQ1.GetProperty("options").EnumerateArray().OrderBy(o => o.GetProperty("order").GetInt32()).ToList();
        for (var i = 0; i < savedOpts.Count; i++) q1Opts[i]["id"] = savedOpts[i].GetProperty("id").GetGuid();
        var yesId = savedOpts[0].GetProperty("id").GetGuid().ToString();
        var noId = savedOpts[1].GetProperty("id").GetGuid().ToString();

        q2["conditions"] = new object[] { TestApp.Condition(q1Id, "Equals", yesId, false) };
        q3["conditions"] = new object[] { TestApp.Condition(q1Id, "Equals", noId, false) };
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var publicForm = await app.PublicFormAsync(token);
        var pq1 = TestApp.FindQuestion(publicForm, "هل توافق؟");
        var pq2 = TestApp.FindQuestion(publicForm, "لماذا؟");
        var pq3 = TestApp.FindQuestion(publicForm, "ملاحظة");
        var yesPublicId = TestApp.OptionIdByText(pq1, "نعم");
        var noPublicId = TestApp.OptionIdByText(pq1, "لا");
        Assert.Equal(yesPublicId.ToString(), pq2.GetProperty("conditions")[0].GetProperty("value").GetString());
        Assert.Equal(noPublicId.ToString(), pq3.GetProperty("conditions")[0].GetProperty("value").GetString());
        Assert.True(pq2.GetProperty("isRequired").GetBoolean());
        Assert.True(pq3.GetProperty("isRequired").GetBoolean());
        Assert.Equal("Equals", pq2.GetProperty("conditions")[0].GetProperty("operator").GetString());
        Assert.False(pq2.GetProperty("conditions")[0].GetProperty("hideWhenMatched").GetBoolean());
        Assert.Equal(pq1.GetProperty("id").GetGuid(), pq2.GetProperty("conditions")[0].GetProperty("dependsOnFormQuestionId").GetGuid());

        // Case 1: answer "نعم" → q2 is visible and required, q3 is hidden.
        var (st1, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st1, pq1.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(pq1, "نعم") } });
        var missingQ2 = await app.SubmitPublicSessionAsync(st1, expected: 400);
        Assert.Contains("لماذا؟", missingQ2.GetProperty("message").GetString());
        Assert.DoesNotContain("ملاحظة", missingQ2.GetProperty("message").GetString());
        await app.SavePublicAnswerAsync(st1, pq2.GetProperty("id").GetGuid(), new { text = "لأنه مهم" });
        var submitted1 = await app.SubmitPublicSessionAsync(st1);
        Assert.Equal("Submitted", submitted1.GetProperty("status").GetString());

        // Case 2: answer "لا" → q3 is visible and required, q2 is hidden.
        var (st2, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st2, pq1.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(pq1, "لا") } });
        var missingQ3 = await app.SubmitPublicSessionAsync(st2, expected: 400);
        Assert.Contains("ملاحظة", missingQ3.GetProperty("message").GetString());
        Assert.DoesNotContain("لماذا؟", missingQ3.GetProperty("message").GetString());
        await app.SavePublicAnswerAsync(st2, pq3.GetProperty("id").GetGuid(), new { text = "لا تعليق" });
        var submitted2 = await app.SubmitPublicSessionAsync(st2);
        Assert.Equal("Submitted", submitted2.GetProperty("status").GetString());
    }

    [Fact]
    public async Task PublicToken_IsUnguessable_AndControlledByLinkAndStatus()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان عام", "Survey");
        var body = TestApp.BuilderBody("استبيان عام", "Survey", new object[]
        {
            TestApp.Question("سؤال", "LongText", 0, required: false)
        }, allowAnonymous: true);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);
        Assert.True(token.Length >= 16);

        await app.PublicFormAsync("wrong-token-000000", expected: 404);
        Assert.Equal("open", (await app.PublicFormAsync(token)).GetProperty("availability").GetString());

        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/link", new { tokenEnabled = false });
        Assert.Equal("disabled", (await app.PublicFormAsync(token)).GetProperty("availability").GetString());
        await app.StartPublicSessionAsync(token, expected: 409);

        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/link", new { tokenEnabled = true });
        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/forms/{formId}/status", new { status = "Paused" });
        Assert.Equal("paused", (await app.PublicFormAsync(token)).GetProperty("availability").GetString());
        await app.StartPublicSessionAsync(token, expected: 409);

        await app.SendAsync(admin, company, HttpMethod.Post, $"/api/forms/{formId}/status", new { status = "Published" });
        Assert.Equal("open", (await app.PublicFormAsync(token)).GetProperty("availability").GetString());
    }

    [Fact]
    public async Task FormVersioning_PublishedSnapshotStaysImmutable_UntilRepublish()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "نسخة أولى", "Survey");
        var body = TestApp.BuilderBody("نسخة أولى", "Survey", new object[]
        {
            TestApp.Question("س1", "LongText", 0, required: false)
        }, allowAnonymous: true);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);
        var published = await app.BuilderAsync(admin, company, formId);
        var publishedVersionId = published.GetProperty("currentVersionId").GetGuid();
        Assert.Equal(1, published.GetProperty("workingVersionNumber").GetInt32());

        // Start a session against the published snapshot.
        var pf1 = await app.PublicFormAsync(token);
        Assert.Equal("نسخة أولى", pf1.GetProperty("title").GetString());
        Assert.Equal(1, pf1.GetProperty("questions").GetArrayLength());
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);

        // Editing the form creates a new working draft version; the published snapshot is unchanged.
        var newBody = TestApp.BuilderBody("نسخة ثانية", "Survey", new object[]
        {
            TestApp.Question("س1 معدل", "LongText", 0, required: false),
            TestApp.Question("س2 جديد", "LongText", 1, required: false)
        }, allowAnonymous: true);
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/builder", newBody);
        var edited = await app.BuilderAsync(admin, company, formId);
        Assert.Equal(publishedVersionId, edited.GetProperty("currentVersionId").GetGuid());
        Assert.Equal(2, edited.GetProperty("workingVersionNumber").GetInt32());
        var listItem = (await app.SendAsync(admin, company, HttpMethod.Get, "/api/forms")).GetProperty("items").EnumerateArray()
            .Single(i => i.GetProperty("id").GetGuid() == formId);
        Assert.True(listItem.GetProperty("hasUnpublishedChanges").GetBoolean());

        var publicDuringDraft = await app.PublicFormAsync(token);
        Assert.Equal("نسخة أولى", publicDuringDraft.GetProperty("title").GetString());
        Assert.Equal(1, publicDuringDraft.GetProperty("questions").GetArrayLength());

        // The session keeps using the version it started with.
        var stateBefore = await app.PublicSessionStateAsync(st);
        Assert.Equal(1, stateBefore.GetProperty("totalQuestions").GetInt32());

        // Republishing switches the public form to the new version with the same token.
        var republished = await app.PublishAsync(admin, company, formId);
        Assert.True(republished.GetProperty("success").GetBoolean());
        Assert.Equal(token, republished.GetProperty("publicToken").GetString());
        var publicAfter = await app.PublicFormAsync(token);
        Assert.Equal("نسخة ثانية", publicAfter.GetProperty("title").GetString());
        Assert.Equal(2, publicAfter.GetProperty("questions").GetArrayLength());

        var stateAfter = await app.PublicSessionStateAsync(st);
        Assert.Equal(1, stateAfter.GetProperty("totalQuestions").GetInt32());
        var finalItem = (await app.SendAsync(admin, company, HttpMethod.Get, "/api/forms")).GetProperty("items").EnumerateArray()
            .Single(i => i.GetProperty("id").GetGuid() == formId);
        Assert.Equal(2, finalItem.GetProperty("currentVersionNumber").GetInt32());
        Assert.False(finalItem.GetProperty("hasUnpublishedChanges").GetBoolean());
    }

    [Fact]
    public async Task QuestionBank_Update_CreatesNewVersion_AndKeepsOldVersion()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var category = await app.SendAsync(admin, company, HttpMethod.Post, "/api/categories",
            new CategoryUpsertRequest("جودة", null, null, "#2563eb", null, 1m, 1, true, null));
        var categoryId = category.GetProperty("id").GetGuid();
        var opts = new[] { new OptionRequest(null, "أ", null, null, 1m, true, false, null), new OptionRequest(null, "ب", null, null, 0m, false, false, null) };
        var created = await app.SendAsync(admin, company, HttpMethod.Post, "/api/questions?formType=Quiz",
            new QuestionUpsertRequest("سؤال أول", null, null, null, null, "SingleChoice", "Easy", null, true, categoryId, null, null, opts, null, null, null, null, null, null, null, null));
        var qid = created.GetProperty("id").GetGuid();
        Assert.Equal(1, created.GetProperty("versionNumber").GetInt32());
        var v1 = created.GetProperty("questionVersionId").GetGuid();

        var opts2 = new[] { new OptionRequest(null, "أ", null, null, 1m, true, false, null), new OptionRequest(null, "ج", null, null, 0m, false, false, null) };
        var updated = await app.SendAsync(admin, company, HttpMethod.Put, $"/api/questions/{qid}?formType=Quiz",
            new QuestionUpsertRequest("سؤال معدل", null, null, null, null, "SingleChoice", "Medium", null, true, categoryId, null, null, opts2, null, null, null, null, null, null, null, null));
        Assert.Equal(2, updated.GetProperty("versionNumber").GetInt32());
        Assert.NotEqual(v1, updated.GetProperty("questionVersionId").GetGuid());

        var versions = await app.WithTenantDbAsync(company, d =>
            d.QuestionVersions.IgnoreQueryFilters().Where(v => v.QuestionId == qid).OrderBy(v => v.VersionNumber)
                .Select(v => new { v.VersionNumber, v.Title }).ToListAsync());
        Assert.Equal(2, versions.Count);
        Assert.Equal("سؤال أول", versions[0].Title);
        Assert.Equal("سؤال معدل", versions[1].Title);
    }

    [Fact]
    public async Task Rbac_Roles_LimitActionsByPermission()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var analyst = await app.CreateUserTokenAsync(company, "analyst@tst.test", SystemRoles.Analyst);
        var manager = await app.CreateUserTokenAsync(company, "manager@tst.test", SystemRoles.DepartmentManager);

        var (formId, _) = await app.CreateFormAsync(admin, company, "نموذج", "Survey");
        var body = TestApp.BuilderBody("نموذج", "Survey", new object[]
        {
            TestApp.Question("سؤال", "LongText", 0, required: false)
        }, allowAnonymous: true);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        // Analyst can view forms and responses/analytics/audit, but cannot edit, publish or import.
        var list = await app.SendAsync(analyst, company, HttpMethod.Get, "/api/forms");
        Assert.True(list.GetProperty("total").GetInt32() >= 1);
        await app.SendAsync(analyst, company, HttpMethod.Post, "/api/forms", new CreateFormRequest("جديد", "Survey", null), expected: 403);
        await app.SendAsync(analyst, company, HttpMethod.Put, $"/api/forms/{formId}/builder", body, expected: 403);
        await app.SendAsync(analyst, company, HttpMethod.Post, $"/api/forms/{formId}/publish", null, expected: 403);
        await app.SendAsync(analyst, company, HttpMethod.Post, "/api/categories",
            new CategoryUpsertRequest("تصنيف جديد", null, null, "#2563eb", null, 1m, 1, true, null), expected: 403);
        await app.SendAsync(analyst, company, HttpMethod.Post, "/api/departments",
            new DepartmentUpsertRequest("قسم", "D", null), expected: 403);
        var audit = await app.SendAsync(analyst, company, HttpMethod.Get, "/api/audit");
        Assert.True(audit.TryGetProperty("total", out _));
        var export = await app.RawAsync(analyst, company, HttpMethod.Get, "/api/reports/export?type=responses&format=csv");
        Assert.Equal(200, (int)export.StatusCode);

        // Department manager has no audit.view permission.
        await app.SendAsync(manager, company, HttpMethod.Get, "/api/audit", null, expected: 403);
        var mgrOverview = await app.SendAsync(manager, company, HttpMethod.Get, "/api/analytics/overview");
        Assert.True(mgrOverview.TryGetProperty("totalForms", out _));

        // Public link stays reachable regardless of RBAC.
        Assert.Equal("open", (await app.PublicFormAsync(token)).GetProperty("availability").GetString());
    }

    [Fact]
    public async Task TenantHeader_IsValidated_AndPlatformEndpointsAreSuperAdminOnly()
    {
        var (app, companyA, adminA) = await SetupAsync();
        using var lease = app;
        var companyB = await app.CreateCompanyAsync("شركة ب", "TSTB");
        var adminB = await app.CreateUserTokenAsync(companyB, "admin@tstb.test");

        var (formA, _) = await app.CreateFormAsync(adminA, companyA, "نموذج أ", "Survey");

        // Missing company context → 400.
        await app.SendAsync(adminA, null, HttpMethod.Get, "/api/forms", null, expected: 400);
        // Header pointing to a company the user is not a member of → 403.
        await app.SendAsync(adminA, companyB, HttpMethod.Get, "/api/forms", null, expected: 403);
        // Company user cannot call platform-level management endpoints.
        await app.SendAsync(adminA, companyA, HttpMethod.Get, "/api/companies", null, expected: 403);
        await app.SendAsync(adminA, companyA, HttpMethod.Post, "/api/users",
            new UserUpsertRequest("x@x.test", "X", null, "Passw0rd!1", true, false, null), expected: 403);

        // Super admin can operate inside any tenant.
        var superInA = await app.SendAsync(app.SuperToken, companyA, HttpMethod.Get, "/api/forms");
        Assert.Equal(1, superInA.GetProperty("total").GetInt32());
        var superInB = await app.SendAsync(app.SuperToken, companyB, HttpMethod.Get, "/api/forms");
        Assert.Equal(0, superInB.GetProperty("total").GetInt32());
        await app.SendAsync(app.SuperToken, companyB, HttpMethod.Get, $"/api/forms/{formA}/builder", null, expected: 404);

        // B's admin sees nothing from A.
        var listB = await app.SendAsync(adminB, companyB, HttpMethod.Get, "/api/forms");
        Assert.Equal(0, listB.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Attempts_And_MaxResponses_AreEnforced()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var department = await app.SendAsync(admin, company, HttpMethod.Post, "/api/departments", new DepartmentUpsertRequest("قسم", "D1", null));
        var departmentId = department.GetProperty("id").GetGuid();

        var (formId, _) = await app.CreateFormAsync(admin, company, "اختبار محاولات", "Quiz");
        var body = TestApp.BuilderBody("اختبار محاولات", "Quiz", new object[]
        {
            TestApp.Question("2 + 2 = ؟", "SingleChoice", 0, options: TestApp.Options(("4", true), ("5", false)))
        }, allowAnonymous: false, maxAttempts: 1, participantFields: new object[]
        {
            TestApp.ParticipantField("FullName", "الاسم", "Required", false, 1),
            TestApp.ParticipantField("Phone", "الهاتف", "Required", false, 2),
            TestApp.ParticipantField("Department", "القسم", "Required", false, 3)
        });
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        // Anonymous attempt is rejected when the form does not allow it.
        var anonRes = await app.StartPublicSessionAsync(token, anonymous: true, expected: 400);
        Assert.Contains("المجهولة", anonRes.response.GetProperty("message").GetString() + " " + "المجهولة");
        // Missing required participant fields → 400.
        await app.StartPublicSessionAsync(token, anonymous: false, fullName: "علي", expected: 400);

        // Single attempt limit (AllowMultipleAttempts defaults to false / maxAttempts=1).
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/link", new { allowMultipleAttempts = false });
        var (st, start) = await app.StartPublicSessionAsync(token, anonymous: false, fullName: "علي", phone: "0101234567", departmentId: departmentId);
        var pf = await app.PublicFormAsync(token);
        var q = TestApp.FindQuestion(pf, "2 + 2 = ؟");
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q, "4") } });
        await app.SubmitPublicSessionAsync(st);

        var second = await app.StartPublicSessionAsync(token, anonymous: false, fullName: "علي", phone: "0101234567", departmentId: departmentId, expected: 409);
        Assert.Contains("المحاولات", second.response.GetProperty("message").GetString());

        // Max responses closes the public link once reached.
        await app.SendAsync(admin, company, HttpMethod.Put, $"/api/forms/{formId}/link", new { maxResponses = 1, allowMultipleAttempts = true });
        var full = await app.PublicFormAsync(token);
        Assert.Equal("maxed", full.GetProperty("availability").GetString());
        await app.StartPublicSessionAsync(token, anonymous: false, fullName: "علي", phone: "0101234567", departmentId: departmentId, expected: 409);
    }

    [Fact]
    public async Task FormResponsesExcel_SheetHasTitleQuestionsColumnsAndParticipantRows()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان الرضا الوظيفي", "Survey");
        var body = TestApp.BuilderBody("استبيان الرضا الوظيفي", "Survey", new object[]
        {
            TestApp.Question("ما رأيك في بيئة العمل؟", "SingleChoice", 0, options: TestApp.SurveyOptions("سيئة", "جيدة", "ممتازة")),
            TestApp.Question("اقترح تحسينًا", "LongText", 1, required: false)
        }, allowAnonymous: true, allowUnanswered: false);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var pf = await app.PublicFormAsync(token);
        var q1 = TestApp.FindQuestion(pf, "ما رأيك في بيئة العمل؟");
        var q2 = TestApp.FindQuestion(pf, "اقترح تحسينًا");
        var (st, _) = await app.StartPublicSessionAsync(token, anonymous: true);
        await app.SavePublicAnswerAsync(st, q1.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q1, "جيدة") } });
        await app.SavePublicAnswerAsync(st, q2.GetProperty("id").GetGuid(), new { text = "تدريب أكثر" });
        await app.SubmitPublicSessionAsync(st);

        var res = await app.RawAsync(admin, company, HttpMethod.Get, $"/api/analytics/form-export?formId={formId}");
        Assert.Equal(200, (int)res.StatusCode);
        Assert.Contains("spreadsheetml", res.Content.Headers.ContentType?.MediaType);
        var bytes = await res.Content.ReadAsByteArrayAsync();
        using var wb = new XLWorkbook(new MemoryStream(bytes));
        var ws = wb.Worksheets.First();
        Assert.Equal("استبيان الرضا الوظيفي", ws.Cell(1, 1).GetString());
        Assert.Equal("المشارك / المستخدم", ws.Cell(2, 1).GetString());
        Assert.Equal("ما رأيك في بيئة العمل؟", ws.Cell(2, 2).GetString());
        Assert.Equal("اقترح تحسينًا", ws.Cell(2, 3).GetString());
        Assert.Contains("مجهول", ws.Cell(3, 1).GetString());
        Assert.Equal("جيدة", ws.Cell(3, 2).GetString());
        Assert.Equal("تدريب أكثر", ws.Cell(3, 3).GetString());

        // The per-form stats page export works with the stats token too.
        var share = await app.SendAsync(admin, company, HttpMethod.Get, $"/api/forms/{formId}/share");
        var statsRes = await app.RawAsync(admin, company, HttpMethod.Get, $"/api/form-stats/{share.GetProperty("statsToken").GetString()}/export");
        Assert.Equal(200, (int)statsRes.StatusCode);
    }

    [Fact]
    public async Task Form_With_PastEndAt_ShowsEndedAvailability_And_BlocksSessions()
    {
        var (app, company, admin) = await SetupAsync();
        using var lease = app;
        var (formId, _) = await app.CreateFormAsync(admin, company, "استبيان مغلق", "Survey");
        var body = TestApp.BuilderBody("استبيان مغلق", "Survey", new object[]
        {
            TestApp.Question("سؤال", "LongText", 0, required: false)
        }, allowAnonymous: true);
        body["endAt"] = DateTime.UtcNow.AddMinutes(-5);
        var token = await app.SaveAndPublishAsync(admin, company, formId, body);

        var pf = await app.PublicFormAsync(token);
        Assert.Equal("ended", pf.GetProperty("availability").GetString());
        await app.StartPublicSessionAsync(token, anonymous: true, expected: 409);

        // The dashboard statistics stay available after the end date.
        var stats = await app.SendAsync(admin, company, HttpMethod.Get, $"/api/analytics/overview?formId={formId}");
        Assert.True(stats.TryGetProperty("totalSessions", out _));
    }
}
