using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using UniAsk.Application.Abstractions;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Ai;

/// <summary>OpenAI-compatible chat completions provider (works with any provider exposing /chat/completions).</summary>
public class OpenAiCompatibleProvider : IAiProvider
{
    private readonly IHttpClientFactory _httpFactory;
    private readonly ILogger<OpenAiCompatibleProvider> _logger;

    public OpenAiCompatibleProvider(IHttpClientFactory httpFactory, ILogger<OpenAiCompatibleProvider> logger)
    {
        _httpFactory = httpFactory;
        _logger = logger;
    }

    public string Name => "openai-compatible";

    public async Task<AiResponse> CompleteAsync(AiRequest request, AiOptions options, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(options.BaseUrl) || string.IsNullOrWhiteSpace(options.ApiKey))
            return new AiResponse(false, null, Name, options.Model ?? "", Error: "لم يتم ضبط مزود الذكاء الاصطناعي");

        var url = options.BaseUrl.TrimEnd('/') + "/chat/completions";
        var lastError = "";
        for (var attempt = 0; attempt <= Math.Max(0, options.MaxRetries); attempt++)
        {
            try
            {
                var client = _httpFactory.CreateClient("ai");
                client.Timeout = TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 10, 180));
                using var req = new HttpRequestMessage(HttpMethod.Post, url);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.ApiKey);
                var payload = new
                {
                    model = options.Model,
                    temperature = (double)options.Temperature,
                    max_tokens = options.MaxTokens,
                    response_format = new { type = "json_object" },
                    messages = new object[]
                    {
                        new { role = "system", content = request.System },
                        new { role = "user", content = request.User }
                    }
                };
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
                using var resp = await client.SendAsync(req, ct);
                var body = await resp.Content.ReadAsStringAsync(ct);
                if (!resp.IsSuccessStatusCode)
                {
                    lastError = $"HTTP {(int)resp.StatusCode}: {(body.Length > 300 ? body[..300] : body)}";
                    if ((int)resp.StatusCode is 429 or >= 500) { await Task.Delay(400 * (attempt + 1), ct); continue; }
                    return new AiResponse(false, null, Name, options.Model ?? "", Error: lastError);
                }
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                var content = root.GetProperty("choices")[0].GetProperty("message").GetProperty("content").GetString() ?? "";
                content = StripCodeFence(content);
                int? tokensIn = null, tokensOut = null;
                if (root.TryGetProperty("usage", out var usage))
                {
                    if (usage.TryGetProperty("prompt_tokens", out var pt)) tokensIn = pt.GetInt32();
                    if (usage.TryGetProperty("completion_tokens", out var ot)) tokensOut = ot.GetInt32();
                }
                return new AiResponse(true, content, Name, options.Model ?? "", tokensIn, tokensOut);
            }
            catch (Exception ex) when (attempt < options.MaxRetries)
            {
                lastError = ex.Message;
                await Task.Delay(400 * (attempt + 1), ct);
            }
            catch (Exception ex)
            {
                lastError = ex.Message;
            }
        }
        _logger.LogWarning("AI request failed for {Task}: {Error}", request.TaskName, lastError);
        return new AiResponse(false, null, Name, options.Model ?? "", Error: lastError);
    }

    private static string StripCodeFence(string content)
    {
        var c = content.Trim();
        if (!c.StartsWith("```")) return c;
        var firstNewLine = c.IndexOf('\n');
        if (firstNewLine > 0) c = c[(firstNewLine + 1)..];
        if (c.EndsWith("```")) c = c[..^3];
        return c.Trim();
    }
}

public class AiProviderResolver : IAiProviderResolver
{
    private readonly UniAskDbContext _db;
    private readonly IDataProtector _protector;

    public AiProviderResolver(UniAskDbContext db, IDataProtectionProvider provider)
    {
        _db = db;
        _protector = provider.CreateProtector("UniAsk.AiKeys.v1");
    }

    public async Task<AiOptions> ResolveAsync(Guid companyId, CancellationToken ct = default)
    {
        var config = await _db.AiProviderConfigs.AsNoTracking().FirstOrDefaultAsync(c => c.CompanyId == companyId && c.IsEnabled, ct)
                     ?? await _db.AiProviderConfigs.AsNoTracking().FirstOrDefaultAsync(c => c.CompanyId == null && c.IsEnabled, ct);
        if (config == null || string.Equals(config.Provider, "none", StringComparison.OrdinalIgnoreCase))
            return new AiOptions("none", null, null, null, 0.1m, 4000, 60, 2);
        return new AiOptions(config.Provider, config.BaseUrl, UnprotectKey(config.ApiKeyProtected), config.Model, config.Temperature, config.MaxTokens, config.TimeoutSeconds, config.MaxRetries);
    }

    public string? ProtectKey(string apiKey) => string.IsNullOrWhiteSpace(apiKey) ? null : _protector.Protect(apiKey.Trim());

    public string? UnprotectKey(string? protectedKey)
    {
        if (string.IsNullOrWhiteSpace(protectedKey)) return null;
        try { return _protector.Unprotect(protectedKey); } catch { return null; }
    }
}

/// <summary>
/// Deterministic rule-based engine used when no external AI provider is configured.
/// It never invents content: it cleans lines, detects questions/options, and classifies by keyword matching against the company's category tree.
/// </summary>
public static class HeuristicEngine
{
    private static readonly Regex QuestionNumbering = new(@"^\s*(?:[\(\)\d٠-٩]+\s*[-\.\)\:،]|[A-Za-z][\)\.]|[أ-ي][\)\.])\s*", RegexOptions.Compiled);
    private static readonly Regex OptionPrefix = new(@"^\s*(?:[A-Za-z]|[أ-ي]|[ivxIVX]+|\d{1,2})\s*[\)\.\-–:]\s*", RegexOptions.Compiled);
    private static readonly Regex OptionPrefixMarker = new(@"^\s*(?:[A-Za-z]|[أ-ي]|[ivxIVX]+|\d{1,2})\s*[\)\.\-–:]\s*", RegexOptions.Compiled);

    public static string CleanText(string raw, out bool changed)
    {
        var text = raw.Replace("\r", " ").Replace("\t", " ").Trim();
        text = Regex.Replace(text, @"\s+", " ");
        text = Regex.Replace(text, @"([\?؟!\.])\1+", "$1");
        text = Regex.Replace(text, @"\s+([\?؟!،,\.:])", "$1");
        changed = text != raw.Trim();
        return text;
    }

    public class DetectedQuestion
    {
        public string OriginalText { get; set; } = "";
        public string CleanedText { get; set; } = "";
        public string Location { get; set; } = "";
        public string SuggestedType { get; set; } = "SingleChoice";
        public List<string> Options { get; set; } = new();
        public string? ExplicitAnswer { get; set; }
        public string? Description { get; set; }
        public bool IsUncertain { get; set; }
        public string? Reason { get; set; }
    }

    public static List<DetectedQuestion> Detect(string sectionText, string location)
    {
        var lines = sectionText.Replace("\r", "").Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
        var results = new List<DetectedQuestion>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        DetectedQuestion? current = null;

        void FinalizeCurrent()
        {
            if (current == null) return;
            Resolve(current);
            results.Add(current);
            current = null;
        }

        foreach (var line in lines)
        {
            var isQuestion = (line.Contains('?') || line.Contains('؟')) || (line.EndsWith(':') && line.Length > 6) || (QuestionNumbering.IsMatch(line) && line.Length > 10 && !OptionPrefix.IsMatch(line));
            var answerHint = Regex.Match(line, @"(?:الإجابة الصحيحة|الإجابة|الجواب|Answer|Correct)\s*[:\-]\s*(.+)", RegexOptions.IgnoreCase);
            if (answerHint.Success && current != null)
            {
                current.ExplicitAnswer = answerHint.Groups[1].Value.Trim();
                continue;
            }
            if (current != null && OptionPrefixMarker.IsMatch(line) && line.Length < 300 && !line.Contains('?') && !line.Contains('؟') &&
                (current.SuggestedType is "SingleChoice" or "MultipleChoice" or "TrueFalse"))
            {
                var opt = OptionPrefix.Replace(line, "").Trim();
                if (opt.Length > 0) { current.Options.Add(opt); current.SuggestedType = "SingleChoice"; continue; }
            }
            if (isQuestion)
            {
                FinalizeCurrent();
                var cleaned = CleanText(QuestionNumbering.Replace(line, "").Trim(), out _);
                if (cleaned.Length < 8) continue;
                if (!seen.Add(Normalize(cleaned))) continue; // duplicate detection
                current = new DetectedQuestion { OriginalText = line, CleanedText = cleaned, Location = location, SuggestedType = "SingleChoice" };
            }
            else if (current != null && !OptionPrefixMarker.IsMatch(line) && line.Length > 40 && current.Options.Count == 0 && current.Description == null)
            {
                current.Description = CleanText(line, out _);
            }
            else if (current == null && line.Length > 20 && !results.Any() && line.StartsWith("?")) { }
            else if (current != null && current.Options.Count > 0 && OptionPrefixMarker.IsMatch(line))
            {
                var opt = OptionPrefix.Replace(line, "").Trim();
                if (opt.Length > 0) current.Options.Add(opt);
            }
        }
        FinalizeCurrent();
        return results;
    }

    private static void Resolve(DetectedQuestion q)
    {
        var text = q.CleanedText;
        if (Regex.IsMatch(text, @"^(?:true|false|صح\s*أم\s*خطأ|صح\s*أو\s*خطأ|نعم\s*أم\s*لا|نعم\s*أو\s*لا)\b", RegexOptions.IgnoreCase) ||
            Regex.IsMatch(text, @"\b(?:True\s*/\s*False|صح\s*/\s*خطأ|نعم\s*/\s*لا)\b", RegexOptions.IgnoreCase))
        {
            q.SuggestedType = "TrueFalse";
            if (q.Options.Count < 2) q.Options = new List<string> { "صح", "خطأ" };
            return;
        }
        if (q.Options.Count >= 2)
        {
            q.SuggestedType = Regex.IsMatch(text, @"(?:اختر أكثر|كل ما ينطبق|أكثر من إجابة|اختر كل|select all|multiple)", RegexOptions.IgnoreCase) ? "MultipleChoice" : "SingleChoice";
            return;
        }
        if (Regex.IsMatch(text, @"(?:قيّم|قيم|مدى رضاك|درجة الموافقة|rate|rating|على مقياس|مقياس من)", RegexOptions.IgnoreCase))
        {
            q.SuggestedType = "LinearScale";
            return;
        }
        if (Regex.IsMatch(text, @"(?:كم عدد|كم مرة|عدد|How many|How much)", RegexOptions.IgnoreCase) && Regex.IsMatch(text, @"(?:عدد|كم|how many|how much)", RegexOptions.IgnoreCase))
        {
            q.SuggestedType = "Numeric";
            return;
        }
        if (Regex.IsMatch(text, @"(?:اشرح|وضح|اذكر|صف|اقترح|Explain|Describe|List)", RegexOptions.IgnoreCase))
        {
            q.SuggestedType = "LongText";
            return;
        }
        if (Regex.IsMatch(text, @"(?:ما هو|ما هي|من هو|متى|أين|كيف|لماذا|هل|What|Which|Who|When|Where|Why|How)", RegexOptions.IgnoreCase) && !q.Options.Any())
        {
            q.SuggestedType = "ShortText";
            q.IsUncertain = true;
            q.Reason = "لم يتم العثور على خيارات في المستند؛ نوع السؤال تقديري ويحتاج مراجعة بشرية";
            return;
        }
        q.IsUncertain = true;
        q.Reason = "نوع السؤال غير مؤكد — راجعه يدويًا";
    }

    private static string Normalize(string s) => Regex.Replace(s, @"[\s\?؟\.\،\,\:\-]", "").ToLowerInvariant();

    /// <summary>Keyword-based classification against the category hierarchy. Returns (categoryId, subCategoryId, confidence, reason).</summary>
    public static (Guid? categoryId, Guid? subCategoryId, decimal confidence, string? reason) Classify(string questionText, List<(Guid Id, Guid? ParentId, string Name, string? Description)> categories)
    {
        var text = questionText.ToLowerInvariant();
        (Guid categoryId, Guid subCategoryId, decimal confidence)? best = null;
        var roots = categories.Where(c => c.ParentId == null).ToList();
        foreach (var root in roots)
        {
            var rootScore = KeywordScore(text, root.Name, root.Description);
            var subs = categories.Where(c => c.ParentId == root.Id).ToList();
            (Guid, Guid, decimal)? subBest = null;
            foreach (var sub in subs)
            {
                var subScore = KeywordScore(text, sub.Name, sub.Description);
                if (subScore > 0.2m && (subBest == null || subScore > subBest.Value.Item3))
                    subBest = (root.Id, sub.Id, subScore);
            }
            if (subBest != null && subBest.Value.Item3 > (best?.confidence ?? 0)) best = subBest;
            else if (rootScore > 0.2m && (best == null || rootScore > best.Value.confidence)) best = (root.Id, Guid.Empty, rootScore);
        }
        if (best == null || best.Value.confidence < 0.25m) return (null, null, 0.3m, "لا يوجد تطابق واضح مع التصنيفات المتاحة");
        var subId = best.Value.subCategoryId == Guid.Empty ? (Guid?)null : best.Value.subCategoryId;
        var confidence = Math.Min(0.95m, best.Value.confidence);
        return (best.Value.categoryId, subId, Math.Round(confidence, 2), confidence < 0.65m ? "الثقة أقل من الحد المطلوب — يحتاج مراجعة بشرية" : null);
    }

    private static decimal KeywordScore(string text, string name, string? description)
    {
        var keywords = (name + " " + (description ?? "")).ToLowerInvariant().Split(new[] { ' ', '،', ',', '.', '(', ')', '/', '-', ':', '\n' }, StringSplitOptions.RemoveEmptyEntries)
            .Where(w => w.Length >= 3).Distinct().ToList();
        if (keywords.Count == 0) return 0;
        var hits = keywords.Count(k => text.Contains(k));
        return (decimal)hits / keywords.Count;
    }

    public static Dictionary<string, decimal> DifficultyScores => new() { ["Easy"] = 1, ["Medium"] = 1.5m, ["Hard"] = 2 };

    public static List<string> SuggestTags(string text, List<string> knownTags)
    {
        var lower = text.ToLowerInvariant();
        return knownTags.Where(t => lower.Contains(t.ToLowerInvariant())).Take(5).ToList();
    }
}
