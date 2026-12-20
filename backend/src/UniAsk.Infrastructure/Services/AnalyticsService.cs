using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Dtos;
using UniAsk.Domain;
using UniAsk.Domain.Entities;
using UniAsk.Application.Evaluation;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

/// <summary>
/// Reporting engine over tenant-scoped fact projections (sessions, answers, choices, question taxonomy).
/// All aggregations run on the caller's company only, enforced by the EF tenant query filters plus explicit CompanyId predicates.
/// </summary>
public class AnalyticsService
{
    private readonly UniAskDbContext _db;

    public AnalyticsService(UniAskDbContext db) => _db = db;

    // ─────────────────────── Facts ───────────────────────
    private sealed class SessionFact
    {
        public Guid Id; public Guid FormId; public FormType FormType; public Guid? DepartmentId; public bool Anonymous;
        public SessionStatus Status; public DateTime StartedAt; public DateTime? SubmittedAt; public int? DurationSeconds;
    }
    private sealed class AnswerFact
    {
        public Guid Id; public Guid SessionId; public Guid FormQuestionId; public Guid QuestionVersionId;
        public bool IsAnswered; public decimal? NumericValue; public string? AnswerText; public string? JsonValue;
        public decimal? Score; public decimal? MaxScore;
    }
    private sealed class ChoiceFact { public Guid SessionAnswerId; public Guid OptionId; public string Text = ""; public Sentiment Sentiment = Sentiment.Neutral; public int Order; }
    private sealed class QuestionInfo
    {
        public Guid FormQuestionId; public Guid QuestionVersionId; public string Title = ""; public QuestionType Type; public int? ScaleMin; public int? ScaleMax;
        public string FormTitle = ""; public Guid FormId; public Guid? PrimaryCategoryId; public List<Guid> CategoryIds = new();
    }
    private sealed class CategoryInfo { public Guid Id; public string Name = ""; public Guid? ParentId; public string Color = "#2563eb"; public decimal Weight = 1m; }

    private sealed class FactSet
    {
        public List<SessionFact> Sessions = new();
        public List<AnswerFact> Answers = new();
        public List<ChoiceFact> Choices = new();
        public Dictionary<Guid, QuestionInfo> Questions = new();
        public Dictionary<Guid, CategoryInfo> Categories = new();
        public Dictionary<Guid, QuizResult> QuizResults = new();
        public Dictionary<Guid, SurveyResult> SurveyResults = new();
        public Guid? FilterCategoryId;
        public Guid? FilterQuestionId;
    }

    private sealed class Filter
    {
        public Guid? FormId; public FormType? FormType; public DateTime? From; public DateTime? To; public Guid? DepartmentId;
        public Guid? CategoryId; public Guid? QuestionId; public bool? Anonymous; public SessionStatus? Status;

        public static Filter Parse(AnalyticsFilter f) => new()
        {
            FormId = Guid.TryParse(f.FormId, out var fid) ? fid : null,
            FormType = Enum.TryParse<FormType>(f.FormType, true, out var ft) ? ft : null,
            From = f.From, To = f.To,
            DepartmentId = Guid.TryParse(f.DepartmentId, out var did) ? did : null,
            CategoryId = Guid.TryParse(f.CategoryId, out var cid) ? cid : null,
            QuestionId = null,
            Anonymous = f.Anonymous?.ToLowerInvariant() switch { "true" => true, "false" => false, _ => null },
            Status = Enum.TryParse<SessionStatus>(f.Status, true, out var st) ? st : null
        };
    }

    private async Task<FactSet> LoadFactsAsync(Filter f, Guid? questionOverride = null)
    {
        var facts = new FactSet { FilterCategoryId = f.CategoryId, FilterQuestionId = questionOverride ?? f.QuestionId };
        var forms = await _db.Forms.AsNoTracking().Select(x => new { x.Id, x.Type, x.Title }).ToListAsync();
        var formMap = forms.ToDictionary(x => x.Id);

        var sq = _db.FormSessions.AsNoTracking().AsQueryable();
        if (f.FormId != null) sq = sq.Where(s => s.FormId == f.FormId);
        if (f.FormType != null)
        {
            var fids = forms.Where(x => x.Type == f.FormType).Select(x => x.Id).ToList();
            sq = sq.Where(s => fids.Contains(s.FormId));
        }
        if (f.From != null) sq = sq.Where(s => s.StartedAt >= f.From);
        if (f.To != null) sq = sq.Where(s => s.StartedAt < f.To);
        if (f.DepartmentId != null) sq = sq.Where(s => s.DepartmentId == f.DepartmentId);
        if (f.Anonymous != null) sq = f.Anonymous.Value ? sq.Where(s => s.ParticipantId == null) : sq.Where(s => s.ParticipantId != null);
        if (f.Status != null) sq = sq.Where(s => s.Status == f.Status);
        var sessions = await sq.Select(s => new
        {
            s.Id, s.FormId, s.DepartmentId, s.ParticipantId, s.Status, s.StartedAt, s.SubmittedAt, s.DurationSeconds
        }).ToListAsync();
        var sessionIds = sessions.Select(s => s.Id).ToList();

        var rawAnswers = await _db.SessionAnswers.AsNoTracking()
            .Where(a => sessionIds.Contains(a.SessionId))
            .Select(a => new { a.Id, a.SessionId, a.FormQuestionId, a.QuestionVersionId, a.IsAnswered, a.NumericValue, a.AnswerText, a.JsonValue, a.Score, a.MaxScore })
            .ToListAsync();

        var fqIds = rawAnswers.Select(a => a.FormQuestionId).Distinct().ToList();
        var fqs = await _db.FormQuestions.AsNoTracking().Where(q => fqIds.Contains(q.Id))
            .Select(q => new { q.Id, q.QuestionVersionId, q.FormVersionId, TitleOverride = q.TitleOverride, OriginalTitle = q.QuestionVersion!.Title })
            .ToListAsync();
        var fvIds = fqs.Select(q => q.FormVersionId).Distinct().ToList();
        var fvToForm = await _db.FormVersions.AsNoTracking().Where(v => fvIds.Contains(v.Id))
            .Select(v => new { v.Id, v.FormId }).ToDictionaryAsync(v => v.Id, v => v.FormId);
        var qvIds = fqs.Select(q => q.QuestionVersionId).Distinct().ToList();
        var qvs = await _db.QuestionVersions.AsNoTracking().Where(v => qvIds.Contains(v.Id))
            .Select(v => new { v.Id, v.Type, v.ScaleMin, v.ScaleMax, v.PrimaryCategoryId }).ToListAsync();
        var qvMap = qvs.ToDictionary(v => v.Id);
        var qcs = await _db.QuestionCategories.AsNoTracking().Where(c => qvIds.Contains(c.QuestionVersionId))
            .Select(c => new { c.QuestionVersionId, c.CategoryId }).ToListAsync();

        foreach (var q in fqs)
        {
            var qv = qvMap.GetValueOrDefault(q.QuestionVersionId);
            var formId = fvToForm.GetValueOrDefault(q.FormVersionId);
            var form = formMap.GetValueOrDefault(formId);
            var info = new QuestionInfo
            {
                FormQuestionId = q.Id, QuestionVersionId = q.QuestionVersionId, Title = q.TitleOverride ?? q.OriginalTitle,
                Type = qv?.Type ?? QuestionType.ShortText, ScaleMin = qv?.ScaleMin, ScaleMax = qv?.ScaleMax,
                FormTitle = form?.Title ?? "", FormId = formId, PrimaryCategoryId = qv?.PrimaryCategoryId
            };
            info.CategoryIds = qcs.Where(c => c.QuestionVersionId == q.QuestionVersionId).Select(c => c.CategoryId).ToList();
            if (info.CategoryIds.Count == 0 && info.PrimaryCategoryId != null) info.CategoryIds.Add(info.PrimaryCategoryId.Value);
            facts.Questions[q.Id] = info;
        }

        // Category / question filters restrict the effective session set and answer facts.
        if (f.CategoryId != null)
        {
            var allowedAnswers = rawAnswers.Where(a => facts.Questions.TryGetValue(a.FormQuestionId, out var qi) && qi.CategoryIds.Contains(f.CategoryId.Value)).ToList();
            var allowedSessions = allowedAnswers.Select(a => a.SessionId).ToHashSet();
            sessions = sessions.Where(s => allowedSessions.Contains(s.Id)).ToList();
            rawAnswers = allowedAnswers;
        }
        if (facts.FilterQuestionId != null)
        {
            var allowedAnswers = rawAnswers.Where(a => a.FormQuestionId == facts.FilterQuestionId).ToList();
            var allowedSessions = allowedAnswers.Select(a => a.SessionId).ToHashSet();
            sessions = sessions.Where(s => allowedSessions.Contains(s.Id)).ToList();
            rawAnswers = allowedAnswers;
        }

        facts.Sessions = sessions.Select(s => new SessionFact
        {
            Id = s.Id, FormId = s.FormId, FormType = formMap.GetValueOrDefault(s.FormId)?.Type ?? FormType.Survey,
            DepartmentId = s.DepartmentId, Anonymous = s.ParticipantId == null, Status = s.Status,
            StartedAt = s.StartedAt, SubmittedAt = s.SubmittedAt, DurationSeconds = s.DurationSeconds
        }).ToList();
        facts.Answers = rawAnswers.Select(a => new AnswerFact
        {
            Id = a.Id, SessionId = a.SessionId, FormQuestionId = a.FormQuestionId, QuestionVersionId = a.QuestionVersionId,
            IsAnswered = a.IsAnswered, NumericValue = a.NumericValue, AnswerText = a.AnswerText, JsonValue = a.JsonValue, Score = a.Score, MaxScore = a.MaxScore
        }).ToList();

        var answerIds = facts.Answers.Select(a => a.Id).ToList();
        var rawChoices = await _db.AnswerChoices.AsNoTracking()
            .Where(c => answerIds.Contains(c.SessionAnswerId))
            .Select(c => new { c.SessionAnswerId, c.QuestionOptionId }).ToListAsync();
        var qvIdsInFacts = facts.Questions.Values.Select(q => q.QuestionVersionId).Distinct().ToList();
        var options = await _db.QuestionOptions.AsNoTracking()
            .Where(o => qvIdsInFacts.Contains(o.QuestionVersionId))
            .Select(o => new { o.Id, o.Text, o.Order, o.Sentiment }).ToListAsync();
        var optMap = options.ToDictionary(o => o.Id);
        facts.Choices = rawChoices.Select(c => new ChoiceFact
        {
            SessionAnswerId = c.SessionAnswerId, OptionId = c.QuestionOptionId,
            Text = optMap.GetValueOrDefault(c.QuestionOptionId)?.Text ?? "",
            Sentiment = optMap.GetValueOrDefault(c.QuestionOptionId)?.Sentiment ?? Sentiment.Neutral,
            Order = optMap.GetValueOrDefault(c.QuestionOptionId)?.Order ?? 0
        }).ToList();

        facts.Categories = await _db.Categories.AsNoTracking().Select(c => new CategoryInfo { Id = c.Id, Name = c.Name, ParentId = c.ParentId, Color = c.Color, Weight = c.Weight })
            .ToDictionaryAsync(c => c.Id);
        var effectiveSessionIds = facts.Sessions.Select(s => s.Id).ToList();
        if (effectiveSessionIds.Count > 0)
        {
            facts.QuizResults = await _db.QuizResults.AsNoTracking().Where(q => effectiveSessionIds.Contains(q.SessionId)).ToDictionaryAsync(q => q.SessionId);
            facts.SurveyResults = await _db.SurveyResults.AsNoTracking().Where(q => effectiveSessionIds.Contains(q.SessionId)).ToDictionaryAsync(q => q.SessionId);
        }
        return facts;
    }

    // ─────────────────────── Sentiment helpers ───────────────────────
    private static (int positive, int neutral, int negative) SentimentCounts(AnswerFact a, QuestionInfo qi, List<ChoiceFact> choices)
    {
        if (!a.IsAnswered) return (0, 0, 0);
        if (qlOptionTypes.Contains(qi.Type) && qi.Type != QuestionType.Ranking)
        {
            int p = 0, n = 0, u = 0;
            foreach (var c in choices)
            {
                if (c.Sentiment == Sentiment.Positive) p++;
                else if (c.Sentiment == Sentiment.Negative) n++;
                else u++;
            }
            if (p + n + u > 0) return (p, u, n);
        }
        if (a.NumericValue != null)
        {
            var min = qi.ScaleMin ?? 1m; var max = qi.ScaleMax ?? 5m;
            var ratio = max > min ? (double)((a.NumericValue.Value - min) / (max - min)) : 0;
            if (ratio <= 0.4) return (0, 0, 1);
            if (ratio >= 0.7) return (1, 0, 0);
            return (0, 1, 0);
        }
        if (!string.IsNullOrWhiteSpace(a.AnswerText)) return (0, 0, 0);
        return (0, 0, 0);
    }

    private static readonly HashSet<QuestionType> qlOptionTypes = new()
    {
        QuestionType.SingleChoice, QuestionType.MultipleChoice, QuestionType.Dropdown, QuestionType.RatingScale,
        QuestionType.TrueFalse, QuestionType.YesNo, QuestionType.Ranking, QuestionType.Matrix, QuestionType.MultiStatement
    };

    private sealed class Metric
    {
        public HashSet<Guid> AnswerIds = new();
        public double RatingSum; public int RatingCount;
        public int Positive; public int Neutral; public int Negative;
        public double ScoreSum; public double MaxScoreSum;
        public void Add(AnswerFact a, QuestionInfo qi, List<ChoiceFact> choices)
        {
            AnswerIds.Add(a.Id);
            if (a.NumericValue != null && qi.Type is QuestionType.LinearScale or QuestionType.Numeric or QuestionType.RatingScale)
            {
                RatingSum += (double)a.NumericValue.Value; RatingCount++;
            }
            var (p, u, n) = SentimentCounts(a, qi, choices);
            Positive += p; Neutral += u; Negative += n;
            if (a.MaxScore is > 0) { ScoreSum += (double)(a.Score ?? 0); MaxScoreSum += (double)a.MaxScore.Value; }
        }
        public int Responses => AnswerIds.Count;
        public double? AvgRating => RatingCount > 0 ? Math.Round(RatingSum / RatingCount, 2) : null;
        public double NegativeRate => Positive + Neutral + Negative > 0 ? Math.Round((double)Negative / (Positive + Neutral + Negative) * 100, 1) : 0;
        public double PositiveRate => Positive + Neutral + Negative > 0 ? Math.Round((double)Positive / (Positive + Neutral + Negative) * 100, 1) : 0;
        public double? QuizScore => MaxScoreSum > 0 ? Math.Round(ScoreSum / MaxScoreSum * 100, 1) : null;
    }

    // ─────────────────────── Overview ───────────────────────
    public async Task<OverviewDto> GetOverviewAsync(AnalyticsFilter filter)
    {
        var f = Filter.Parse(filter);
        var facts = await LoadFactsAsync(f);
        var forms = await _db.Forms.AsNoTracking().Select(x => new { x.Id, x.Type, x.Status }).ToListAsync();
        var participants = await _db.Participants.AsNoTracking().CountAsync();
        var completed = facts.Sessions.Count(s => s.Status == SessionStatus.Submitted);
        var abandoned = facts.Sessions.Count(s => s.Status == SessionStatus.Abandoned);
        var expired = facts.Sessions.Count(s => s.Status == SessionStatus.Expired);
        var active = facts.Sessions.Count(s => s.Status == SessionStatus.InProgress);
        var finished = completed + abandoned + expired;
        var durations = facts.Sessions.Where(s => s.Status == SessionStatus.Submitted && s.DurationSeconds != null).Select(s => (double)s.DurationSeconds.Value).ToList();
        var quizScores = facts.QuizResults.Values.Select(q => (double)q.Percentage).ToList();

        var dayFrom = (f.From ?? DateTime.UtcNow.Date.AddDays(-13));
        var days = facts.Sessions.Where(s => s.StartedAt >= dayFrom).GroupBy(s => s.StartedAt.ToString("yyyy-MM-dd"))
            .Select(g => new ParticipationPointDto(g.Key, g.Count(), g.Count(x => x.Status == SessionStatus.Submitted)))
            .OrderBy(x => x.Date).ToArray();

        var byType = new[] { FormType.Quiz, FormType.Survey }.Select(t => new FormTypeStatDto(t.ToString(),
            forms.Count(x => x.Type == t), facts.Sessions.Count(s => s.FormType == t), facts.Sessions.Count(s => s.FormType == t && s.Status == SessionStatus.Submitted))).ToArray();

        return new OverviewDto(forms.Count, forms.Count(x => x.Status is FormStatus.Published or FormStatus.Scheduled), participants,
            facts.Sessions.Count, completed, active,
            finished > 0 ? Math.Round((double)completed / finished * 100, 1) : 0,
            finished > 0 ? Math.Round((double)abandoned / finished * 100, 1) : 0,
            durations.Count > 0 ? Math.Round(durations.Average(), 1) : 0,
            quizScores.Count > 0 ? Math.Round(quizScores.Average(), 1) : (double?)null, days, byType, finished, abandoned, expired);
    }

    // ─────────────────────── Departments ───────────────────────
    public async Task<DepartmentAnalyticsDto[]> GetDepartmentsAsync(AnalyticsFilter filter)
    {
        var f = Filter.Parse(filter);
        var facts = await LoadFactsAsync(f);
        var deps = await _db.Departments.AsNoTracking().OrderBy(d => d.Name).ToListAsync();
        var answersBySession = facts.Answers.Where(a => a.IsAnswered).GroupBy(a => a.SessionId).ToDictionary(g => g.Key, g => g.ToList());
        var choicesByAnswer = facts.Choices.GroupBy(c => c.SessionAnswerId).ToDictionary(g => g.Key, g => g.ToList());
        var result = new List<DepartmentAnalyticsDto>();

        foreach (var dep in deps)
        {
            var sessions = facts.Sessions.Where(s => s.DepartmentId == dep.Id).ToList();
            if (f.DepartmentId != null && f.DepartmentId != dep.Id) continue;
            var sessionIds = sessions.Select(s => s.Id).ToHashSet();
            var total = new Metric();
            var perCategory = new Dictionary<Guid, Metric>();
            foreach (var s in sessions)
            {
                if (!answersBySession.TryGetValue(s.Id, out var list)) continue;
                foreach (var a in list)
                {
                    if (!facts.Questions.TryGetValue(a.FormQuestionId, out var qi)) continue;
                    var ch = choicesByAnswer.GetValueOrDefault(a.Id) ?? new List<ChoiceFact>();
                    total.Add(a, qi, ch);
                    foreach (var cid in qi.CategoryIds.Where(facts.Categories.ContainsKey).Distinct())
                    {
                        if (!perCategory.TryGetValue(cid, out var m)) perCategory[cid] = m = new Metric();
                        m.Add(a, qi, ch);
                    }
                }
            }
            var quizAvg = sessions.Select(s => facts.QuizResults.GetValueOrDefault(s.Id)).Where(q => q != null).Select(q => (double?)q!.Percentage).DefaultIfEmpty((double?)null).Average();
            var surveyAvg = sessions.Select(s => facts.SurveyResults.GetValueOrDefault(s.Id)).Where(sr => sr != null && sr.AverageNumeric != null).Select(sr => (double?)sr!.AverageNumeric.Value).DefaultIfEmpty((double?)null).Average();

            var surveyNeg = sessions.Sum(s => facts.SurveyResults.GetValueOrDefault(s.Id)?.NegativeCount ?? 0);
            var surveyPos = sessions.Sum(s => facts.SurveyResults.GetValueOrDefault(s.Id)?.PositiveCount ?? 0);
            var surveyNeu = sessions.Sum(s => facts.SurveyResults.GetValueOrDefault(s.Id)?.NeutralCount ?? 0);
            var sentimentTotal = surveyNeg + surveyPos + surveyNeu;
            double negRate = sentimentTotal > 0 ? Math.Round((double)surveyNeg / sentimentTotal * 100, 1) : total.NegativeRate;
            double posRate = sentimentTotal > 0 ? Math.Round((double)surveyPos / sentimentTotal * 100, 1) : total.PositiveRate;

            var issues = perCategory.OrderByDescending(kv => kv.Value.Negative * facts.Categories[kv.Key].Weight).Take(5).Select(kv =>
            {
                var cat = facts.Categories[kv.Key];
                return new IssueStatDto(cat.Name, kv.Value.Responses, kv.Value.AvgRating, kv.Value.NegativeRate,
                    Math.Round(kv.Value.Negative * (double)cat.Weight, 1), kv.Value.Negative);
            }).ToArray();
            var posCount = sentimentTotal > 0 ? surveyPos : total.Positive;
            var neuCount = sentimentTotal > 0 ? surveyNeu : total.Neutral;
            var negCount = sentimentTotal > 0 ? surveyNeg : total.Negative;

            result.Add(new DepartmentAnalyticsDto(dep.Id, dep.Name,
                await _db.Participants.AsNoTracking().CountAsync(p => p.DepartmentId == dep.Id),
                sessions.Count, sessions.Count(s => s.Status == SessionStatus.Submitted),
                quizAvg, surveyAvg, negRate, posRate, total.Negative, issues, posCount, neuCount, negCount));
        }
        return result.OrderByDescending(d => d.Sessions).ToArray();
    }

    // ─────────────────────── Categories ───────────────────────
    public async Task<CategoryAnalyticsDto[]> GetCategoriesAsync(AnalyticsFilter filter)
    {
        var f = Filter.Parse(filter);
        var facts = await LoadFactsAsync(f);
        var answers = facts.Answers.Where(a => a.IsAnswered).ToList();
        var choicesByAnswer = facts.Choices.GroupBy(c => c.SessionAnswerId).ToDictionary(g => g.Key, g => g.ToList());
        var sessionDept = facts.Sessions.ToDictionary(s => s.Id, s => s.DepartmentId);
        var depNames = await _db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name);

        var metrics = new Dictionary<Guid, Metric>();
        var deptMetrics = new Dictionary<Guid, Dictionary<Guid, Metric>>();
        var choiceCounts = new Dictionary<Guid, Dictionary<string, int>>();
        var trend = new Dictionary<Guid, List<(DateTime month, Metric m)>>();

        foreach (var a in answers)
        {
            if (!facts.Questions.TryGetValue(a.FormQuestionId, out var qi)) continue;
            var ch = choicesByAnswer.GetValueOrDefault(a.Id) ?? new List<ChoiceFact>();
            var categories = qi.CategoryIds.Where(facts.Categories.ContainsKey).Distinct().ToList();
            if (facts.FilterCategoryId != null) categories = categories.Where(c => c == facts.FilterCategoryId).ToList();
            foreach (var cid in categories)
            {
                if (!metrics.TryGetValue(cid, out var m)) metrics[cid] = m = new Metric();
                m.Add(a, qi, ch);
                var s = facts.Sessions.FirstOrDefault(x => x.Id == a.SessionId);
                if (s == null) continue;
                if (s.DepartmentId != null)
                {
                    if (!deptMetrics.TryGetValue(cid, out var dm)) deptMetrics[cid] = dm = new();
                    if (!dm.TryGetValue(s.DepartmentId.Value, out var dmm)) dm[s.DepartmentId.Value] = dmm = new Metric();
                    dmm.Add(a, qi, ch);
                }
                if (ch.Count > 0)
                {
                    if (!choiceCounts.TryGetValue(cid, out var cc)) choiceCounts[cid] = cc = new();
                    foreach (var c in ch) cc[c.Text] = cc.GetValueOrDefault(c.Text) + 1;
                }
                var month = new DateTime(s.StartedAt.Year, s.StartedAt.Month, 1, 0, 0, 0, DateTimeKind.Utc);
                if (!trend.TryGetValue(cid, out var tl)) trend[cid] = tl = new();
                var tm = tl.FirstOrDefault(x => x.month == month);
                if (tm.m == null) { tm = (month, new Metric()); tl.Add(tm); }
                tm.m.Add(a, qi, ch);
            }
        }

        var list = new List<CategoryAnalyticsDto>();
        foreach (var cat in facts.Categories.Values)
        {
            if (!metrics.TryGetValue(cat.Id, out var m)) continue;
            var mostCommon = choiceCounts.TryGetValue(cat.Id, out var cc) && cc.Count > 0 ? cc.OrderByDescending(kv => kv.Value).First().Key : null;
            var trendPoints = (trend.TryGetValue(cat.Id, out var tl) ? tl : new()).OrderBy(x => x.month).TakeLast(6)
                .Select(x => new TrendPointDto(x.month.ToString("yyyy-MM"), x.m.Responses, x.m.AvgRating, x.m.NegativeRate, x.m.Negative, Math.Round(x.m.Negative * (double)cat.Weight, 1))).ToArray();
            var byDept = (deptMetrics.TryGetValue(cat.Id, out var dm) ? dm : new())
                .OrderByDescending(kv => kv.Value.Responses).Take(10)
                .Select(kv => new DepartmentCategoryDto(depNames.GetValueOrDefault(kv.Key, "غير محدد"), kv.Value.Responses, kv.Value.AvgRating, kv.Value.NegativeRate,
                    kv.Value.Positive, kv.Value.Neutral, kv.Value.Negative)).ToArray();
            list.Add(new CategoryAnalyticsDto(cat.Id, cat.Name, cat.ParentId, cat.Color, m.Responses, m.AvgRating, m.NegativeRate, m.PositiveRate,
                mostCommon, Math.Round(m.Negative * (double)cat.Weight, 1), trendPoints, byDept, m.Positive, m.Neutral, m.Negative));
        }
        return list.OrderByDescending(c => c.WeightedNegative).ThenByDescending(c => c.Responses).ToArray();
    }

    // ─────────────────────── Question analytics ───────────────────────
    public async Task<QuestionAnalyticsDto> GetQuestionAnalyticsAsync(Guid formQuestionId, AnalyticsFilter filter)
    {
        var f = Filter.Parse(filter);
        var fq = await _db.FormQuestions.AsNoTracking()
            .Include(q => q.QuestionVersion!).ThenInclude(v => v.Options)
            .Include(q => q.QuestionVersion!).ThenInclude(v => v.MatrixRows)
            .FirstOrDefaultAsync(q => q.Id == formQuestionId) ?? throw new Application.Abstractions.AppException("السؤال غير موجود", 404);
        var title = fq.TitleOverride ?? fq.QuestionVersion!.Title;
        var qv = fq.QuestionVersion!;
        var facts = await LoadFactsAsync(f, formQuestionId);
        var companyId = _db.TenantId;
        var sessionIds = facts.Sessions.Select(s => s.Id).ToList();

        var displayEvents = await _db.SessionEvents.AsNoTracking()
            .Where(e => e.CompanyId == companyId && e.FormQuestionId == formQuestionId && e.Type == SessionEventTypes.QuestionDisplayed && sessionIds.Contains(e.SessionId))
            .Select(e => new { e.SessionId, e.OccurredAt }).ToListAsync();
        var answered = facts.Answers.Where(a => a.IsAnswered).ToList();
        var choices = facts.Choices;
        var answerIds = facts.Answers.Select(a => a.Id).ToList();
        var changes = answerIds.Count == 0 ? 0 : await _db.AnswerVersions.AsNoTracking()
            .CountAsync(v => v.CompanyId == companyId && v.FormQuestionId == formQuestionId && v.EventType == AnswerEventType.Modified && sessionIds.Contains(v.SessionId));
        var durations = await _db.SessionAnswers.AsNoTracking()
            .Where(a => a.CompanyId == companyId && a.FormQuestionId == formQuestionId && a.IsAnswered && a.AnswerDurationSeconds != null && sessionIds.Contains(a.SessionId))
            .Select(a => a.AnswerDurationSeconds!.Value).ToListAsync();

        var distribution = new List<DistributionItemDto>();
        if (fq.QuestionVersion.Options.Count > 0 && qv.Type != QuestionType.Ranking)
        {
            var total = choices.Count;
            distribution = qv.Options.OrderBy(o => o.Order).Select(o =>
            {
                var count = choices.Count(c => c.OptionId == o.Id);
                return new DistributionItemDto(o.Text, count, total > 0 ? Math.Round((double)count / total * 100, 1) : 0);
            }).ToList();
        }
        else if (answered.Any(a => a.NumericValue != null))
        {
            var total = answered.Count(a => a.NumericValue != null);
            distribution = answered.Where(a => a.NumericValue != null).GroupBy(a => a.NumericValue!.Value.ToString("0.##"))
                .Select(g => new DistributionItemDto(g.Key, g.Count(), Math.Round((double)g.Count() / total * 100, 1))).OrderBy(x => x.Label).ToList();
        }
        else if (answered.Any(a => !string.IsNullOrWhiteSpace(a.AnswerText)))
        {
            var total = answered.Count(a => !string.IsNullOrWhiteSpace(a.AnswerText));
            distribution = answered.Where(a => !string.IsNullOrWhiteSpace(a.AnswerText)).GroupBy(a => a.AnswerText!.Trim())
                .OrderByDescending(g => g.Count()).Take(10).Select(g => new DistributionItemDto(g.Key.Length > 80 ? g.Key[..80] : g.Key, g.Count(), Math.Round((double)g.Count() / total * 100, 1))).ToList();
        }

        // Matrix / MultiStatement: one distribution per row (rowId -> selected optionId stored in JsonValue).
        var rowStats = new List<MatrixRowStatsDto>();
        if (qv.Type is QuestionType.Matrix or QuestionType.MultiStatement && qv.MatrixRows.Count > 0 && qv.Options.Count > 0)
        {
            var optText = qv.Options.ToDictionary(o => o.Id, o => o.Text);
            var perRow = qv.MatrixRows.OrderBy(r => r.Order).Select(r => r.Id).ToDictionary(id => id, _ => new Dictionary<Guid, int>());
            foreach (var a in answered)
            {
                foreach (var kv in QuizEvaluator.ParseRowAnswers(a.JsonValue))
                    if (perRow.TryGetValue(kv.Key, out var counts) && optText.ContainsKey(kv.Value))
                        counts[kv.Value] = counts.GetValueOrDefault(kv.Value) + 1;
            }
            foreach (var r in qv.MatrixRows.OrderBy(r => r.Order))
            {
                var counts = perRow[r.Id];
                var total = counts.Values.Sum();
                var dist = qv.Options.OrderBy(o => o.Order).Select(o =>
                {
                    var c = counts.GetValueOrDefault(o.Id);
                    return new DistributionItemDto(o.Text, c, total > 0 ? Math.Round((double)c / total * 100, 1) : 0);
                }).ToArray();
                var nonZero = dist.Where(d => d.Count > 0).ToList();
                rowStats.Add(new MatrixRowStatsDto(r.Label, dist,
                    nonZero.OrderByDescending(d => d.Count).FirstOrDefault()?.Label,
                    nonZero.OrderBy(d => d.Count).FirstOrDefault()?.Label));
            }
        }

        var optionDist = distribution.Where(d => d.Count > 0).ToList();
        var most = optionDist.OrderByDescending(d => d.Count).FirstOrDefault()?.Label;
        var least = optionDist.OrderBy(d => d.Count).FirstOrDefault()?.Label;

        var answeredSessionIds = answered.Select(a => a.SessionId).ToHashSet();
        var viewedSessionIds = displayEvents.Select(e => e.SessionId).ToHashSet();
        var abandonedAfterView = viewedSessionIds.Count(id => !answeredSessionIds.Contains(id));
        var depNames = await _db.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.Name);
        var byDept = facts.Sessions.Where(s => s.DepartmentId != null).GroupBy(s => s.DepartmentId!.Value).Select(g =>
        {
            var ids = g.Select(x => x.Id).ToHashSet();
            var deptAnswers = answered.Where(a => ids.Contains(a.SessionId)).ToList();
            var deptAnswerIds = deptAnswers.Select(a => a.Id).ToHashSet();
            var optCounts = choices.Where(c => deptAnswerIds.Contains(c.SessionAnswerId)).GroupBy(c => c.Text).ToDictionary(x => x.Key, x => x.Count());
            var nums = deptAnswers.Where(a => a.NumericValue != null).Select(a => (double)a.NumericValue!.Value).ToList();
            return new DepartmentQuestionDto(depNames.GetValueOrDefault(g.Key, "غير محدد"), deptAnswers.Count, nums.Count > 0 ? Math.Round(nums.Average(), 2) : null, optCounts);
        }).Where(d => d.Answers > 0 || true).OrderByDescending(d => d.Answers).Take(15).ToArray();

        return new QuestionAnalyticsDto(formQuestionId, title, qv.Type.ToString(), viewedSessionIds.Count, answered.Count, changes,
            durations.Count > 0 ? Math.Round(durations.Average(), 1) : null, abandonedAfterView, distribution.ToArray(), most, least, byDept, facts.Questions.GetValueOrDefault(formQuestionId)?.FormTitle ?? "",
            rowStats.Count > 0 ? rowStats.ToArray() : null);
    }

    // ─────────────────────── Emerging issues ───────────────────────
    public async Task<EmergingIssueDto[]> GetEmergingIssuesAsync(int days = 30)
    {
        var now = DateTime.UtcNow;
        var recentFrom = now.AddDays(-days).Date;
        var prevFrom = recentFrom.AddDays(-days);
        var all = await _db.FormSessions.AsNoTracking().Where(s => s.StartedAt >= prevFrom)
            .Select(s => new { s.Id, s.StartedAt }).ToListAsync();
        var ids = all.Select(a => a.Id).ToList();
        var answers = await _db.SessionAnswers.AsNoTracking().Where(a => a.IsAnswered && ids.Contains(a.SessionId))
            .Select(a => new { a.Id, a.SessionId, a.FormQuestionId, a.NumericValue }).ToListAsync();
        var fqIds = answers.Select(a => a.FormQuestionId).Distinct().ToList();
        var qvs = await _db.FormQuestions.AsNoTracking().Where(q => fqIds.Contains(q.Id))
            .Select(q => new { q.Id, q.QuestionVersionId, Type = q.QuestionVersion!.Type, q.QuestionVersion.ScaleMin, q.QuestionVersion.ScaleMax }).ToListAsync();
        var qvIds = qvs.Select(q => q.QuestionVersionId).Distinct().ToList();
        var qcs = await _db.QuestionCategories.AsNoTracking().Where(c => qvIds.Contains(c.QuestionVersionId))
            .Select(c => new { c.QuestionVersionId, c.CategoryId }).ToListAsync();
        var answerIds = answers.Select(a => a.Id).ToList();
        var choices = await _db.AnswerChoices.AsNoTracking().Where(c => answerIds.Contains(c.SessionAnswerId))
            .Join(_db.QuestionOptions.AsNoTracking(), c => c.QuestionOptionId, o => o.Id, (c, o) => new { c.SessionAnswerId, Sentiment = o.Sentiment ?? Sentiment.Neutral }).ToListAsync();
        var choiceMap = choices.GroupBy(c => c.SessionAnswerId).ToDictionary(g => g.Key, g => g.ToList());
        var cats = await _db.Categories.AsNoTracking().ToDictionaryAsync(c => c.Id);
        var sessionStart = all.ToDictionary(s => s.Id, s => s.StartedAt);

        var recent = new Dictionary<Guid, double>(); var previous = new Dictionary<Guid, double>();
        var qvMap = qvs.ToDictionary(q => q.Id);
        var catsByQv = qcs.GroupBy(c => c.QuestionVersionId).ToDictionary(g => g.Key, g => g.Select(x => x.CategoryId).ToList());
        foreach (var a in answers)
        {
            if (!qvMap.TryGetValue(a.FormQuestionId, out var qi)) continue;
            var list = catsByQv.GetValueOrDefault(qi.QuestionVersionId) ?? new();
            double neg = 0;
            if (choiceMap.TryGetValue(a.Id, out var chs) && chs.Count > 0) neg = chs.Count(c => c.Sentiment == Sentiment.Negative);
            else if (a.NumericValue != null)
            {
                var min = qi.ScaleMin ?? 1m; var max = qi.ScaleMax ?? 5m;
                var ratio = max > min ? (double)((a.NumericValue.Value - min) / (max - min)) : 0;
                if (ratio <= 0.4) neg = 1;
            }
            if (neg <= 0) continue;
            var start = sessionStart[a.SessionId];
            var target = start >= recentFrom ? recent : previous;
            foreach (var cid in list) target[cid] = target.GetValueOrDefault(cid) + neg;
        }
        return cats.Values.Select(c => new
        {
            cat = c,
            recentNeg = recent.GetValueOrDefault(c.Id),
            prevNeg = previous.GetValueOrDefault(c.Id)
        }).Where(x => x.recentNeg > 0 || x.prevNeg > 0).Select(x => new EmergingIssueDto(x.cat.Name,
            (int)Math.Round(x.recentNeg), (int)Math.Round(x.prevNeg),
            x.prevNeg > 0 ? Math.Round((x.recentNeg - x.prevNeg) / x.prevNeg * 100, 1) : (x.recentNeg > 0 ? 100 : 0),
            Math.Round(x.recentNeg * (double)x.cat.Weight, 1))).OrderByDescending(x => x.WeightedImpact).Take(10).ToArray();
    }
}
