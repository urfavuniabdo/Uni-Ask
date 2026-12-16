using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Dtos;

namespace UniAsk.Tests;

/// <summary>Acceptance tests for the multi-tenancy guarantee: one company can never read or change another company's data.</summary>
public class MultiTenantAcceptanceTests
{
    private sealed record TenantSeed(Guid CompanyId, string AdminToken, Guid FormId, string FormToken, Guid SessionId,
        Guid QuestionId, Guid CategoryId, Guid DepartmentId, Guid JobId);

    private static async Task<TenantSeed> SeedTenantAsync(TestApp app, string name, string code, string email)
    {
        var companyId = await app.CreateCompanyAsync(name, code);
        var admin = await app.CreateUserTokenAsync(companyId, email);
        var dep = await app.SendAsync(admin, companyId, HttpMethod.Post, "/api/departments", new DepartmentUpsertRequest("قسم " + code, "D-" + code, null));
        var departmentId = dep.GetProperty("id").GetGuid();
        var cat = await app.SendAsync(admin, companyId, HttpMethod.Post, "/api/categories",
            new CategoryUpsertRequest("تصنيف " + code, null, null, "#2563eb", null, 1m, 1, true, null));
        var categoryId = cat.GetProperty("id").GetGuid();
        var bankQ = await app.SendAsync(admin, companyId, HttpMethod.Post, "/api/questions?formType=Survey",
            new QuestionUpsertRequest("سؤال بنك " + code, null, null, null, null, "ShortText", "Easy", null, true, categoryId, null, null, null, null, null, null, null, null, null, null, null));
        var questionId = bankQ.GetProperty("id").GetGuid();

        var (formId, _) = await app.CreateFormAsync(admin, companyId, "استبيان " + code, "Survey");
        var body = TestApp.BuilderBody("استبيان " + code, "Survey", new object[]
        {
            TestApp.Question("اختر " + code, "SingleChoice", 0, required: true, options: TestApp.SurveyOptions("نعم", "لا")),
            TestApp.Question("ملاحظة " + code, "ShortText", 1, required: false)
        }, allowAnonymous: true, participantFields: new object[]
        {
            TestApp.ParticipantField("Department", "القسم", "Optional", false, 1)
        });
        var formToken = await app.SaveAndPublishAsync(admin, companyId, formId, body);
        var pf = await app.PublicFormAsync(formToken);
        var q = TestApp.FindQuestion(pf, "اختر " + code);
        var (st, _) = await app.StartPublicSessionAsync(formToken, anonymous: true);
        await app.SavePublicAnswerAsync(st, q.GetProperty("id").GetGuid(), new { selectedOptionIds = new[] { TestApp.OptionIdByText(q, "نعم") } });
        await app.SubmitPublicSessionAsync(st);
        var sessionId = await app.WithTenantDbAsync(companyId, d =>
            d.FormSessions.IgnoreQueryFilters().Where(s => s.SessionToken == st).Select(s => s.Id).SingleAsync());

        var upload = await app.UploadAsync(admin, companyId, "/api/imports", "استيراد " + code, "q.txt",
            "1. ما هي عاصمة مصر؟\nأ) القاهرة\nب) الإسكندرية\nج) أسوان\nالإجابة الصحيحة: أ\n");
        var jobId = upload.GetProperty("id").GetGuid();
        return new TenantSeed(companyId, admin, formId, formToken, sessionId, questionId, categoryId, departmentId, jobId);
    }

    private static async Task<(TestApp app, TenantSeed a, TenantSeed b)> SetupTwoTenantsAsync()
    {
        var app = await new TestApp().InitAsync();
        var a = await SeedTenantAsync(app, "شركة أ", "TENA", "admin@tena.test");
        var b = await SeedTenantAsync(app, "شركة ب", "TENB", "admin@tenb.test");
        return (app, a, b);
    }

    [Fact]
    public async Task Acceptance01_FormsList_ShowsOnlyOwnTenantForms()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var listA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/forms");
        Assert.Equal(1, listA.GetProperty("total").GetInt32());
        Assert.Equal("استبيان TENA", listA.GetProperty("items")[0].GetProperty("title").GetString());

        var listB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/forms");
        Assert.Equal(1, listB.GetProperty("total").GetInt32());
        Assert.Equal("استبيان TENB", listB.GetProperty("items")[0].GetProperty("title").GetString());
        Assert.DoesNotContain(listB.GetProperty("items").EnumerateArray(), i => i.GetProperty("id").GetGuid() == a.FormId);
    }

    [Fact]
    public async Task Acceptance02_FormBuilder_GetSaveAndQr_CrossTenantReturn404()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/forms/{a.FormId}/builder", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/forms/{a.FormId}/builder",
            TestApp.BuilderBody("استيلاء", "Survey", new object[] { TestApp.Question("سؤال", "LongText", 0, required: false) }), expected: 404);
        var qr = await app.RawAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/forms/{a.FormId}/qr");
        Assert.Equal(404, (int)qr.StatusCode);

        // The original form is unchanged.
        var original = await app.BuilderAsync(a.AdminToken, a.CompanyId, a.FormId);
        Assert.Equal("استبيان TENA", original.GetProperty("title").GetString());
    }

    [Fact]
    public async Task Acceptance03_FormLifecycleOperations_CrossTenantReturn404()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/forms/{a.FormId}/publish", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/forms/{a.FormId}/duplicate", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/forms/{a.FormId}/status", new { status = "Closed" }, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/forms/{a.FormId}/link", new { tokenEnabled = false }, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/forms/{a.FormId}/regenerate-token", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Delete, $"/api/forms/{a.FormId}", null, expected: 404);

        var stillThere = await app.BuilderAsync(a.AdminToken, a.CompanyId, a.FormId);
        Assert.Equal("استبيان TENA", stillThere.GetProperty("title").GetString());
        Assert.True(stillThere.GetProperty("tokenEnabled").GetBoolean());
        Assert.Equal("Published", stillThere.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Acceptance04_SessionsListDetailAndLive_AreTenantScoped()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;

        var sessionsA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/sessions");
        Assert.Equal(1, sessionsA.GetProperty("total").GetInt32());
        Assert.True(a.SessionId == sessionsA.GetProperty("items")[0].GetProperty("id").GetGuid(), $"expected {a.SessionId} but got {sessionsA.GetRawText()}");
        var detailA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, $"/api/sessions/{a.SessionId}");
        Assert.Equal("استبيان TENA", detailA.GetProperty("formTitle").GetString());

        var sessionsB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/sessions");
        Assert.Equal(1, sessionsB.GetProperty("total").GetInt32());
        Assert.Equal(b.SessionId, sessionsB.GetProperty("items")[0].GetProperty("id").GetGuid());
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/sessions/{a.SessionId}", null, expected: 404);

        var liveB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/live/stats");
        Assert.DoesNotContain(liveB.GetProperty("recent").EnumerateArray(), r => r.GetProperty("sessionId").GetGuid() == a.SessionId);
        var liveA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/live/stats");
        Assert.True(liveA.GetProperty("completedToday").GetInt32() >= 1);
    }

    [Fact]
    public async Task Acceptance05_SessionExport_CannotReadOtherTenantSession()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var foreign = await app.RawAsync(b.AdminToken, b.CompanyId, HttpMethod.Get,
            $"/api/reports/export?type=session&format=csv&sessionId={a.SessionId}");
        Assert.Equal(404, (int)foreign.StatusCode);
        var body = await foreign.Content.ReadAsStringAsync();
        Assert.DoesNotContain("استبيان TENA", body);

        var own = await app.RawAsync(a.AdminToken, a.CompanyId, HttpMethod.Get,
            $"/api/reports/export?type=session&format=csv&sessionId={a.SessionId}");
        Assert.Equal(200, (int)own.StatusCode);
        Assert.Contains("استبيان TENA", await own.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Acceptance06_QuestionBank_IsTenantScoped()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var listB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/questions?search=" + Uri.EscapeDataString("سؤال بنك TENA"));
        Assert.Equal(0, listB.GetProperty("total").GetInt32());
        var listA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/questions?search=" + Uri.EscapeDataString("سؤال بنك TENA"));
        Assert.Equal(1, listA.GetProperty("total").GetInt32());

        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/questions/{a.QuestionId}", null, expected: 404);
        var update = new QuestionUpsertRequest("تعديل", null, null, null, null, "ShortText", "Easy", null, true, null, null, null, null, null, null, null, null, null, null, null, null);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/questions/{a.QuestionId}?formType=Survey", update, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/questions/{a.QuestionId}/archive", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/questions/{a.QuestionId}/duplicate", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Delete, $"/api/questions/{a.QuestionId}", null, expected: 404);

        var stillOwned = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, $"/api/questions/{a.QuestionId}");
        Assert.Equal("سؤال بنك TENA", stillOwned.GetProperty("title").GetString());
        Assert.False(stillOwned.GetProperty("isArchived").GetBoolean());
    }

    [Fact]
    public async Task Acceptance07_Taxonomy_CategoriesAndDepartments_AreTenantScoped()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var catsB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/categories");
        Assert.Equal(1, catsB.GetArrayLength());
        Assert.Equal("تصنيف TENB", catsB[0].GetProperty("name").GetString());
        var depsB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/departments");
        Assert.Equal(1, depsB.GetArrayLength());
        Assert.Equal("قسم TENB", depsB[0].GetProperty("name").GetString());

        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/categories/{a.CategoryId}",
            new CategoryUpsertRequest("تعديل", null, null, "#000000", null, 1m, 1, true, null), expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Delete, $"/api/categories/{a.CategoryId}", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/departments/{a.DepartmentId}",
            new DepartmentUpsertRequest("تعديل", "X", null), expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Delete, $"/api/departments/{a.DepartmentId}", null, expected: 404);

        var catsA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/categories");
        Assert.Equal(1, catsA.GetArrayLength());
        Assert.Equal("تصنيف TENA", catsA[0].GetProperty("name").GetString());
    }

    [Fact]
    public async Task Acceptance08_ImportJobs_AreTenantScoped()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var jobsB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/imports");
        Assert.Equal(1, jobsB.GetArrayLength());
        Assert.NotEqual(a.JobId, jobsB[0].GetProperty("id").GetGuid());

        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/imports/{a.JobId}", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/imports/{a.JobId}/resume", null, expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/imports/{a.JobId}/drafts/{Guid.NewGuid()}",
            new ImportDraftUpdateRequest("تعديل", null, null, null, null, null, null, null, null), expected: 404);
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, $"/api/imports/{a.JobId}/finalize",
            new FinalizeImportRequest(true, null, null, null), expected: 404);

        var jobA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, $"/api/imports/{a.JobId}");
        Assert.Equal("Uploaded", jobA.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Acceptance09_Analytics_CountsOnlyOwnTenantData()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var overviewA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/analytics/overview");
        Assert.Equal(1, overviewA.GetProperty("totalForms").GetInt32());
        Assert.Equal(1, overviewA.GetProperty("totalSessions").GetInt32());
        Assert.Equal(1, overviewA.GetProperty("completedSessions").GetInt32());

        var overviewB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/analytics/overview");
        Assert.Equal(1, overviewB.GetProperty("totalForms").GetInt32());
        Assert.Equal(1, overviewB.GetProperty("totalSessions").GetInt32());

        // Filtering B's analytics by A's identifiers returns empty, never A's data.
        var byForm = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/analytics/overview?formId={a.FormId}");
        Assert.Equal(0, byForm.GetProperty("totalSessions").GetInt32());
        var deps = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/analytics/departments?formId={a.FormId}");
        Assert.All(deps.EnumerateArray(), d =>
        {
            Assert.Equal(0, d.GetProperty("sessions").GetInt32());
            Assert.Equal(0, d.GetProperty("participants").GetInt32());
        });
        var cats = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, $"/api/analytics/categories?formId={a.FormId}");
        Assert.All(cats.EnumerateArray(), c =>
        {
            Assert.Equal(0, c.GetProperty("responses").GetInt32());
            Assert.DoesNotContain("TENA", c.GetProperty("name").GetString() ?? "");
        });
    }

    [Fact]
    public async Task Acceptance10_AuditLog_IsTenantScoped()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var auditA = await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/audit?pageSize=100");
        var itemsA = auditA.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(itemsA, i => i.GetProperty("entityId").GetString() == a.FormId.ToString());

        var auditB = await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Get, "/api/audit?pageSize=100");
        var itemsB = auditB.GetProperty("items").EnumerateArray().ToList();
        Assert.DoesNotContain(itemsB, i => i.GetProperty("entityId").GetString() == a.FormId.ToString());
        Assert.DoesNotContain(itemsB, i => i.GetProperty("entityId").GetString() == a.SessionId.ToString());
        Assert.All(itemsB, i => Assert.DoesNotContain("TENA", i.GetProperty("summary").GetString() ?? ""));
    }

    [Fact]
    public async Task Acceptance11_NonMemberCompanyHeader_IsForbiddenEverywhere()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var endpoints = new[]
        {
            ("GET", "/api/forms"), ("GET", $"/api/forms/{a.FormId}/builder"), ("GET", "/api/sessions"), ("GET", $"/api/questions"),
            ("GET", "/api/categories"), ("GET", "/api/departments"), ("GET", "/api/analytics/overview"), ("GET", "/api/audit"),
            ("GET", "/api/imports"), ("GET", "/api/live/stats")
        };
        foreach (var (method, url) in endpoints)
        {
            var res = await app.RawAsync(a.AdminToken, b.CompanyId, new HttpMethod(method), url);
            Assert.True((int)res.StatusCode == 403, $"{method} {url} with foreign company header returned {(int)res.StatusCode}, expected 403");
        }
    }

    [Fact]
    public async Task Acceptance12_MissingCompanyHeader_IsRejectedOnTenantEndpoints()
    {
        var (app, a, _) = await SetupTwoTenantsAsync();
        using var _app = app;
        var urls = new[]
        {
            "/api/forms", "/api/sessions", "/api/questions", "/api/categories", "/api/departments",
            "/api/analytics/overview", "/api/audit", "/api/imports", "/api/live/stats"
        };
        foreach (var url in urls)
        {
            var res = await app.RawAsync(a.AdminToken, null, HttpMethod.Get, url);
            Assert.True((int)res.StatusCode == 400, $"GET {url} without company header returned {(int)res.StatusCode}, expected 400");
        }
    }

    [Fact]
    public async Task Acceptance13_PlatformEndpoints_RejectTenantAdmins()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var calls = new (HttpMethod method, string url, object? body)[]
        {
            (HttpMethod.Get, "/api/companies", null),
            (HttpMethod.Get, $"/api/companies/{b.CompanyId}", null),
            (HttpMethod.Post, "/api/companies", new CompanyUpsertRequest("شركة", "NEW", null, null, "#2563eb", "#1d4ed8", null, null, null)),
            (HttpMethod.Put, $"/api/companies/{b.CompanyId}", new CompanyUpsertRequest("شركة", "TENB", null, null, "#2563eb", "#1d4ed8", null, null, null)),
            (HttpMethod.Post, $"/api/companies/{b.CompanyId}/status", new StatusRequest("Suspended")),
            (HttpMethod.Get, $"/api/companies/{b.CompanyId}/settings", null),
            (HttpMethod.Get, $"/api/companies/{b.CompanyId}/roles", null),
            (HttpMethod.Get, "/api/users", null),
            (HttpMethod.Post, "/api/users", new UserUpsertRequest("new@tena.test", "New", null, "Passw0rd!1", true, false, null)),
            (HttpMethod.Get, "/api/companies/compare", null)
        };
        foreach (var (method, url, body) in calls)
        {
            var res = await app.RawAsync(a.AdminToken, a.CompanyId, method, url, body);
            Assert.True((int)res.StatusCode == 403, $"{method} {url} by tenant admin returned {(int)res.StatusCode}, expected 403");
        }
    }

    [Fact]
    public async Task Acceptance14_SuperAdmin_OperatesInsideOneCompanyContextAtATime()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;
        var companies = await app.SendAsync(app.SuperToken, null, HttpMethod.Get, "/api/companies");
        var ids = companies.EnumerateArray().Select(c => c.GetProperty("id").GetGuid()).ToList();
        Assert.Contains(a.CompanyId, ids);
        Assert.Contains(b.CompanyId, ids);

        // Super admin in company A context sees A's data.
        var builderA = await app.SendAsync(app.SuperToken, a.CompanyId, HttpMethod.Get, $"/api/forms/{a.FormId}/builder");
        Assert.Equal("استبيان TENA", builderA.GetProperty("title").GetString());
        var sessionA = await app.SendAsync(app.SuperToken, a.CompanyId, HttpMethod.Get, $"/api/sessions/{a.SessionId}");
        Assert.Equal("استبيان TENA", sessionA.GetProperty("formTitle").GetString());

        // When the active context is B, A's resources are not reachable even for the super admin.
        await app.SendAsync(app.SuperToken, b.CompanyId, HttpMethod.Get, $"/api/forms/{a.FormId}/builder", null, expected: 404);
        await app.SendAsync(app.SuperToken, b.CompanyId, HttpMethod.Get, $"/api/sessions/{a.SessionId}", null, expected: 404);

        // Cross-company comparison is a platform-only report.
        var compare = await app.SendAsync(app.SuperToken, null, HttpMethod.Get, "/api/companies/compare");
        Assert.True(compare.GetArrayLength() >= 2);
        await app.SendAsync(a.AdminToken, a.CompanyId, HttpMethod.Get, "/api/analytics/compare", null, expected: 403);
    }

    [Fact]
    public async Task Acceptance15_CrossTenantForeignKeys_AreRejected()
    {
        var (app, a, b) = await SetupTwoTenantsAsync();
        using var lease = app;

        // B cannot create a question that references A's category.
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Post, "/api/questions?formType=Survey",
            new QuestionUpsertRequest("سؤال", null, null, null, null, "ShortText", "Easy", null, true, a.CategoryId, null, null, null, null, null, null, null, null, null, null, null), expected: 400);

        // B cannot attach A's category to its own form builder.
        await app.SendAsync(b.AdminToken, b.CompanyId, HttpMethod.Put, $"/api/forms/{b.FormId}/builder",
            TestApp.BuilderBody("استبيان TENB", "Survey", new object[]
            {
                TestApp.Question("سؤال", "LongText", 0, required: false, primaryCategoryId: a.CategoryId)
            }, allowAnonymous: true), expected: 400);

        // A public participant cannot pick another company's department when joining B's form.
        await app.SendAsync(null, null, HttpMethod.Post, $"/api/public/forms/{b.FormToken}/sessions",
            new StartSessionRequest(false, "علي", "0101234567", a.DepartmentId, null, null, null, "Test", "Desktop", null), expected: 400);
    }
}
