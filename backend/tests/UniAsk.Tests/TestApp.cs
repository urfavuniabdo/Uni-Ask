using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Infrastructure.Background;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Tenancy;
using Xunit.Sdk;

namespace UniAsk.Tests;

/// <summary>Test host: real API pipeline on a fresh SQLite database and temp storage per test.</summary>
public sealed class TestApp : WebApplicationFactory<global::Program>
{
    public static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);
    public const string SuperEmail = "admin@uniask.local";
    public const string SuperPassword = "Admin@12345";
    public const string Password = "Passw0rd!1";

    private readonly string _root;
    private readonly string _dbPath;
    private string _superToken = "";
    private HttpClient? _client;

    public TestApp()
    {
        _root = Path.Combine(Path.GetTempPath(), "uniask-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(_root);
        _dbPath = Path.Combine(_root, "test.db");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Provider"] = "Sqlite",
            ["ConnectionStrings:DefaultConnection"] = $"Data Source={_dbPath}",
            ["Storage:Root"] = Path.Combine(_root, "storage"),
            ["Seed:SuperAdminEmail"] = SuperEmail,
            ["Seed:SuperAdminPassword"] = SuperPassword,
            ["App:FrontendOrigins"] = "http://localhost:5173"
        }));
        builder.ConfigureTestServices(services =>
        {
            var remove = services.Where(d =>
                d.ServiceType == typeof(DbContextOptions<UniAskDbContext>) ||
                d.ServiceType == typeof(DbContextOptions) ||
                d.ServiceType == typeof(UniAskDbContext) ||
                (d.ServiceType.IsGenericType && d.ServiceType.GetGenericTypeDefinition().Name.StartsWith("IDbContextOptionsConfiguration"))).ToList();
            foreach (var d in remove) services.Remove(d);
            services.AddDbContext<UniAskDbContext>(o => o.UseSqlite($"Data Source={_dbPath}"));
            // Background workers are started manually inside tests so behavior is deterministic.
            services.RemoveAll<IHostedService>();
        });
    }

    public async Task<TestApp> InitAsync()
    {
        Client = CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        var health = await Client.GetAsync("/health");
        health.EnsureSuccessStatusCode();
        _superToken = await LoginTokenAsync(SuperEmail, SuperPassword);
        return this;
    }

    public HttpClient Client
    {
        get => _client ??= CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        private set => _client = value;
    }

    public string SuperToken => _superToken;

    // ───────────────────────── HTTP helpers ─────────────────────────
    public async Task<HttpResponseMessage> RawAsync(string? token, Guid? companyId, HttpMethod method, string url, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        if (!string.IsNullOrEmpty(token)) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (companyId != null) req.Headers.Add("X-Company-Id", companyId.Value.ToString());
        if (body != null) req.Content = new StringContent(JsonSerializer.Serialize(body, JsonOpts), Encoding.UTF8, "application/json");
        return await Client.SendAsync(req);
    }

    public async Task<JsonElement> SendAsync(string? token, Guid? companyId, HttpMethod method, string url, object? body = null, int expected = 200)
    {
        var res = await RawAsync(token, companyId, method, url, body);
        var text = await res.Content.ReadAsStringAsync();
        if ((int)res.StatusCode != expected)
            throw new XunitException($"Expected HTTP {expected} but got {(int)res.StatusCode} for {method} {url}. Body: {text}");
        if (string.IsNullOrWhiteSpace(text)) return default;
        using var doc = JsonDocument.Parse(text);
        return doc.RootElement.Clone();
    }

    public async Task<JsonElement> UploadAsync(string token, Guid companyId, string url, string? title, string fileName, string content, int expected = 200)
    {
        using var form = new MultipartFormDataContent();
        if (title != null) form.Add(new StringContent(title), "title");
        var file = new ByteArrayContent(Encoding.UTF8.GetBytes(content));
        file.Headers.ContentType = new MediaTypeHeaderValue("text/plain");
        form.Add(file, "files", fileName);
        var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = form };
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        req.Headers.Add("X-Company-Id", companyId.ToString());
        var res = await Client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        if ((int)res.StatusCode != expected)
            throw new XunitException($"Expected HTTP {expected} but got {(int)res.StatusCode} for POST {url}. Body: {text}");
        using var doc = JsonDocument.Parse(text);
        return doc.RootElement.Clone();
    }

    // ───────────────────────── DB helpers ─────────────────────────
    public async Task<T> WithTenantDbAsync<T>(Guid companyId, Func<UniAskDbContext, Task<T>> action)
    {
        using var scope = Services.CreateScope();
        var tenant = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.CompanyId = companyId;
        var db = scope.ServiceProvider.GetRequiredService<UniAskDbContext>();
        return await action(db);
    }

    public async Task WithTenantDbAsync(Guid companyId, Func<UniAskDbContext, Task> action)
    {
        using var scope = Services.CreateScope();
        var tenant = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.CompanyId = companyId;
        var db = scope.ServiceProvider.GetRequiredService<UniAskDbContext>();
        await action(db);
    }

    public async Task ProcessImportAsync(Guid companyId, Guid jobId)
    {
        using var scope = Services.CreateScope();
        var tenant = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.CompanyId = companyId;
        var processor = scope.ServiceProvider.GetRequiredService<ImportProcessor>();
        await processor.ProcessAsync(jobId, CancellationToken.None);
    }

    // ───────────────────────── Auth / tenants ─────────────────────────
    public async Task<string> LoginTokenAsync(string email, string password, Guid? companyId = null)
    {
        var body = await SendAsync(null, null, HttpMethod.Post, "/api/auth/login", new LoginRequest(email, password, companyId));
        return body.GetProperty("accessToken").GetString()!;
    }

    public async Task<Guid> CreateCompanyAsync(string name, string code)
    {
        var res = await SendAsync(_superToken, null, HttpMethod.Post, "/api/companies",
            new CompanyUpsertRequest(name, code, null, null, "#2563eb", "#1d4ed8", "Manager", $"{code.ToLowerInvariant()}@test.local", "0100000000"));
        return res.GetProperty("id").GetGuid();
    }

    public async Task<(Guid id, string token)> CreateCompanyUserAsync(Guid companyId, string email, string roleKey = SystemRoles.CompanyAdmin)
    {
        var created = await SendAsync(_superToken, null, HttpMethod.Post, "/api/users",
            new UserUpsertRequest(email, "Test User", "0101111111", Password, true, false, new[] { new AssignmentRequest(companyId, roleKey) }));
        var token = await LoginTokenAsync(email, Password, companyId);
        return (created.GetProperty("id").GetGuid(), token);
    }

    public async Task<string> CreateUserTokenAsync(Guid companyId, string email, string roleKey = SystemRoles.CompanyAdmin)
        => (await CreateCompanyUserAsync(companyId, email, roleKey)).token;

    // ───────────────────────── Builder payload helpers ─────────────────────────
    public static Dictionary<string, object?> BuilderBody(string title, string type, object[] questions, bool allowAnonymous = true,
        int? totalTimeLimitMinutes = null, bool autoSubmitOnTimeout = false, bool allowUnanswered = true,
        bool allowEditAfterSubmit = false, int? maxAttempts = null, decimal? passingPercentage = 50m,
        object[]? participantFields = null, object[]? performanceLevels = null, string? description = null)
    {
        return new Dictionary<string, object?>
        {
            ["title"] = title, ["description"] = description, ["type"] = type,
            ["coverImageUrl"] = null, ["logoUrl"] = null, ["theme"] = "default", ["primaryColor"] = "#2563eb", ["secondaryColor"] = "#1d4ed8",
            ["backgroundStyle"] = "waves", ["fontFamily"] = "Cairo",
            ["welcomeTitle"] = title, ["welcomeMessage"] = description, ["completionTitle"] = "تم الاستلام",
            ["completionMessage"] = "شكرًا", ["thankYouMessage"] = "شكرًا",
            ["startAt"] = null, ["endAt"] = null,
            ["totalTimeLimitMinutes"] = totalTimeLimitMinutes, ["perQuestionTimeLimitSeconds"] = null,
            ["showCountdown"] = true, ["allowBackwardNavigation"] = true, ["allowReview"] = true, ["allowUnanswered"] = allowUnanswered,
            ["autoSubmitOnTimeout"] = autoSubmitOnTimeout, ["allowResume"] = true, ["maxAttempts"] = maxAttempts, ["allowAnswerEditing"] = true,
            ["randomizeQuestions"] = false, ["randomizeOptions"] = false, ["oneQuestionPerPage"] = false,
            ["showProgress"] = true, ["showQuestionNumbers"] = true, ["showResultsImmediately"] = true, ["showCorrectAnswers"] = true,
            ["showExplanations"] = false, ["allowAnonymous"] = allowAnonymous, ["allowEditAfterSubmit"] = allowEditAfterSubmit,
            ["passingPercentage"] = passingPercentage, ["allowPartialScoring"] = true, ["negativePerWrong"] = 0,
            ["sections"] = Array.Empty<object>(), ["questions"] = questions,
            ["participantFields"] = participantFields ?? Array.Empty<object>(),
            ["performanceLevels"] = performanceLevels ?? Array.Empty<object>()
        };
    }

    public static Dictionary<string, object?> Question(string title, string type, int order, bool required = true,
        object[]? options = null, decimal? numericAnswer = null, decimal? numericTolerance = null,
        int? scaleMin = null, int? scaleMax = null, Guid? id = null, object[]? conditions = null,
        Guid? primaryCategoryId = null, string[]? tags = null, string difficulty = "Easy")
    {
        return new Dictionary<string, object?>
        {
            ["id"] = id, ["order"] = order, ["isRequired"] = required, ["title"] = title, ["description"] = null,
            ["type"] = type, ["difficulty"] = difficulty, ["options"] = options ?? Array.Empty<object>(),
            ["matrixRows"] = Array.Empty<object>(), ["numericAnswer"] = numericAnswer, ["numericTolerance"] = numericTolerance,
            ["scaleMin"] = scaleMin, ["scaleMax"] = scaleMax, ["primaryCategoryId"] = primaryCategoryId, ["tags"] = tags,
            ["conditions"] = conditions ?? Array.Empty<object>()
        };
    }

    public static Dictionary<string, object?>[] Options(params (string text, bool correct)[] items)
        => items.Select((o, i) => new Dictionary<string, object?>
        {
            ["id"] = null, ["text"] = o.text, ["order"] = i, ["score"] = o.correct ? 1m : 0m, ["isCorrect"] = o.correct, ["isExclusive"] = false
        }).ToArray();

    public static Dictionary<string, object?>[] SurveyOptions(params string[] texts)
        => texts.Select((t, i) => new Dictionary<string, object?>
        {
            ["id"] = null, ["text"] = t, ["order"] = i, ["score"] = 0m, ["isCorrect"] = false, ["isExclusive"] = false
        }).ToArray();

    public static Dictionary<string, object?> Condition(Guid dependsOn, string op, string? value = null, bool hideWhenMatched = false)
        => new() { ["dependsOnFormQuestionId"] = dependsOn, ["operator"] = op, ["value"] = value, ["hideWhenMatched"] = hideWhenMatched };

    public static Dictionary<string, object?> ParticipantField(string key, string label, string mode, bool isCustom, int order)
        => new() { ["fieldKey"] = key, ["label"] = label, ["mode"] = mode, ["isCustom"] = isCustom, ["order"] = order };

    public static Dictionary<string, object?> Level(string name, decimal min, decimal max, int order, string color = "#2563eb")
        => new() { ["name"] = name, ["minPercentage"] = min, ["maxPercentage"] = max, ["color"] = color, ["order"] = order };

    // ───────────────────────── Forms ─────────────────────────
    public async Task<(Guid id, JsonElement builder)> CreateFormAsync(string token, Guid companyId, string title, string type)
    {
        var created = await SendAsync(token, companyId, HttpMethod.Post, "/api/forms", new CreateFormRequest(title, type, null));
        return (created.GetProperty("id").GetGuid(), created);
    }

    public async Task<string> SaveAndPublishAsync(string token, Guid companyId, Guid formId, Dictionary<string, object?> body)
    {
        await SendAsync(token, companyId, HttpMethod.Put, $"/api/forms/{formId}/builder", body);
        var pub = await SendAsync(token, companyId, HttpMethod.Post, $"/api/forms/{formId}/publish");
        if (!pub.GetProperty("success").GetBoolean())
            throw new XunitException("Publish failed: " + pub.GetRawText());
        return pub.GetProperty("publicToken").GetString()!;
    }

    public async Task<JsonElement> PublishAsync(string token, Guid companyId, Guid formId)
        => await SendAsync(token, companyId, HttpMethod.Post, $"/api/forms/{formId}/publish");

    public async Task<JsonElement> BuilderAsync(string token, Guid companyId, Guid formId)
        => await SendAsync(token, companyId, HttpMethod.Get, $"/api/forms/{formId}/builder");

    // ───────────────────────── Public participation ─────────────────────────
    public async Task<JsonElement> PublicFormAsync(string token, int expected = 200)
        => await SendAsync(null, null, HttpMethod.Get, $"/api/public/forms/{token}", null, expected);

    public async Task<(string sessionToken, JsonElement response)> StartPublicSessionAsync(string formToken, bool anonymous = true,
        string? fullName = null, string? phone = null, Guid? departmentId = null, int expected = 200)
    {
        var res = await SendAsync(null, null, HttpMethod.Post, $"/api/public/forms/{formToken}/sessions",
            new StartSessionRequest(anonymous, fullName, phone, departmentId, null, null, null, "Test", "Desktop", null), expected);
        if (expected != 200) return ("", res);
        return (res.GetProperty("sessionToken").GetString()!, res);
    }

    public async Task<JsonElement> SavePublicAnswerAsync(string sessionToken, Guid questionId, object body, int expected = 200)
        => await SendAsync(null, null, HttpMethod.Put, $"/api/public/sessions/{sessionToken}/answers/{questionId}", body, expected);

    public async Task<JsonElement> SubmitPublicSessionAsync(string sessionToken, int expected = 200)
        => await SendAsync(null, null, HttpMethod.Post, $"/api/public/sessions/{sessionToken}/submit", null, expected);

    public async Task<JsonElement> PublicSessionStateAsync(string sessionToken)
        => await SendAsync(null, null, HttpMethod.Get, $"/api/public/sessions/{sessionToken}");

    public async Task<JsonElement> HeartbeatAsync(string sessionToken)
        => await SendAsync(null, null, HttpMethod.Post, $"/api/public/sessions/{sessionToken}/heartbeat");

    public static JsonElement FindQuestion(JsonElement publicForm, string title)
        => publicForm.GetProperty("questions").EnumerateArray().First(q => q.GetProperty("title").GetString() == title);

    public static Guid OptionIdByText(JsonElement question, string text)
        => question.GetProperty("options").EnumerateArray().First(o => o.GetProperty("text").GetString() == text).GetProperty("id").GetGuid();

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try { SqliteConnection.ClearAllPools(); } catch { }
        try { if (Directory.Exists(_root)) Directory.Delete(_root, true); } catch { }
    }
}
