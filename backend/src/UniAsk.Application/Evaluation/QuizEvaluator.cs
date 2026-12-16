using System.Text.Json;
using UniAsk.Domain;
using UniAsk.Domain.Entities;

namespace UniAsk.Application.Evaluation;

public class AnswerInput
{
    public Guid FormQuestionId { get; set; }
    public bool IsAnswered { get; set; }
    public Guid[] SelectedOptionIds { get; set; } = Array.Empty<Guid>();
    public string? Text { get; set; }
    public decimal? NumericValue { get; set; }
    public bool? BoolValue { get; set; }
    public DateTime? DateValue { get; set; }
    public string? JsonValue { get; set; }
}

public class QuestionEvaluation
{
    public Guid FormQuestionId { get; set; }
    public decimal Score { get; set; }
    public decimal MaxScore { get; set; }
    public bool? IsCorrect { get; set; }
    public bool IsAnswered { get; set; }
    public bool RequiresManualReview { get; set; }
    public string? CorrectAnswerDisplay { get; set; }
    public string? Explanation { get; set; }
    public Dictionary<Guid, bool> MatrixRowResults { get; set; } = new();
}

public class QuizEvaluationResult
{
    public decimal TotalScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal Percentage { get; set; }
    public int CorrectCount { get; set; }
    public int IncorrectCount { get; set; }
    public int UnansweredCount { get; set; }
    public bool IsPassed { get; set; }
    public string? PerformanceLevelName { get; set; }
    public int? PerformanceLevelOrder { get; set; }
    public bool RequiresManualReview { get; set; }
    public List<QuestionEvaluation> Items { get; set; } = new();
    public Dictionary<string, decimal> CategoryPercentages { get; set; } = new();
    public Dictionary<string, decimal> DifficultyPercentages { get; set; } = new();
}

/// <summary>Pure grading logic. Surveys are never graded; use EvaluateSurvey for response statistics.</summary>
public static class QuizEvaluator
{
    public static bool RequiresCorrectAnswer(QuestionType type) => type is QuestionType.SingleChoice or QuestionType.MultipleChoice
        or QuestionType.TrueFalse or QuestionType.YesNo or QuestionType.Dropdown or QuestionType.Numeric or QuestionType.Ranking
        or QuestionType.Matrix or QuestionType.MultiStatement;

    public static bool IsSingleSelectOption(QuestionType type) => type is QuestionType.SingleChoice or QuestionType.Dropdown
        or QuestionType.TrueFalse or QuestionType.YesNo or QuestionType.RatingScale;

    public static decimal QuestionMaxScore(FormQuestion fq, QuestionVersion qv, FormVersion fv)
    {
        var weight = fq.ScoreOverride ?? 1m;
        return qv.Type switch
        {
            QuestionType.MultipleChoice => qv.Options.Where(o => o.IsCorrect && o.Score > 0).Sum(o => o.Score) is var s && s > 0 ? s : weight,
            QuestionType.SingleChoice or QuestionType.TrueFalse or QuestionType.YesNo or QuestionType.Dropdown or QuestionType.RatingScale
                => qv.Options.Where(o => o.Score > 0).Select(o => o.Score).DefaultIfEmpty(weight).Max(),
            _ => weight
        };
    }

    public static QuizEvaluationResult Evaluate(FormVersion fv, IEnumerable<FormQuestion> questions, IEnumerable<AnswerInput> answers)
    {
        var answerMap = answers.ToDictionary(a => a.FormQuestionId);
        var result = new QuizEvaluationResult();
        var categoryTotals = new Dictionary<string, (decimal score, decimal max)>();
        var difficultyTotals = new Dictionary<string, (decimal score, decimal max)>();
        var ordered = questions.OrderBy(q => q.Order).ToList();

        foreach (var fq in ordered)
        {
            var qv = fq.QuestionVersion ?? throw new InvalidOperationException("QuestionVersion must be loaded.");
            answerMap.TryGetValue(fq.Id, out var ans);
            var ev = EvaluateQuestion(fv, fq, qv, ans);
            result.Items.Add(ev);
            result.TotalScore += ev.Score;
            result.MaxScore += ev.MaxScore;
            if (!ev.IsAnswered) result.UnansweredCount++;
            else if (ev.IsCorrect == true) result.CorrectCount++;
            else if (ev.IsCorrect == false) result.IncorrectCount++;
            if (ev.RequiresManualReview) result.RequiresManualReview = true;

            var diffKey = qv.Difficulty.ToString();
            var d = difficultyTotals.GetValueOrDefault(diffKey);
            difficultyTotals[diffKey] = (d.score + ev.Score, d.max + ev.MaxScore);

            var cats = qv.Categories.Where(c => c.Category != null).ToList();
            if (cats.Count == 0 && qv.PrimaryCategoryId != null) cats.Add(new QuestionCategory { CategoryId = qv.PrimaryCategoryId.Value, Weight = 1, IsPrimary = true });
            foreach (var c in cats)
            {
                var key = c.CategoryId.ToString();
                var cur = categoryTotals.GetValueOrDefault(key);
                var w = c.Weight <= 0 ? 1 : c.Weight;
                categoryTotals[key] = (cur.score + ev.Score * w, cur.max + ev.MaxScore * w);
            }
        }

        result.Percentage = result.MaxScore > 0 ? Math.Round(result.TotalScore / result.MaxScore * 100m, 2) : 0m;
        if (fv.PassingPercentage != null) result.IsPassed = result.Percentage >= fv.PassingPercentage.Value;

        var level = fv.PerformanceLevels.OrderBy(l => l.Order).FirstOrDefault(l => result.Percentage >= l.MinPercentage && result.Percentage <= l.MaxPercentage);
        if (level != null) { result.PerformanceLevelName = level.Name; result.PerformanceLevelOrder = level.Order; }

        foreach (var kv in categoryTotals) result.CategoryPercentages[kv.Key] = kv.Value.max > 0 ? Math.Round(kv.Value.score / kv.Value.max * 100m, 2) : 0m;
        foreach (var kv in difficultyTotals) result.DifficultyPercentages[kv.Key] = kv.Value.max > 0 ? Math.Round(kv.Value.score / kv.Value.max * 100m, 2) : 0m;
        return result;
    }

    private static QuestionEvaluation EvaluateQuestion(FormVersion fv, FormQuestion fq, QuestionVersion qv, AnswerInput? ans)
    {
        var weight = fq.ScoreOverride ?? 1m;
        var maxScore = QuestionMaxScore(fq, qv, fv);
        var ev = new QuestionEvaluation { FormQuestionId = fq.Id, MaxScore = maxScore, IsAnswered = ans?.IsAnswered == true && HasValue(qv.Type, ans) };
        if (!ev.IsAnswered) { ev.Score = 0; return ev; }

        var options = qv.Options.OrderBy(o => o.Order).ToList();
        var selected = ans!.SelectedOptionIds ?? Array.Empty<Guid>();
        var negative = fq.NegativePerWrong ?? fv.NegativePerWrong;
        var partial = fq.PartialScoring ?? fv.AllowPartialScoring;

        switch (qv.Type)
        {
            case QuestionType.SingleChoice:
            case QuestionType.Dropdown:
            case QuestionType.RatingScale:
            case QuestionType.TrueFalse:
            case QuestionType.YesNo:
            {
                var opt = options.FirstOrDefault(o => selected.Contains(o.Id));
                if (opt == null) { ev.IsAnswered = false; ev.Score = 0; return ev; }
                ev.IsCorrect = opt.IsCorrect;
                ev.Score = opt.IsCorrect ? (opt.Score > 0 ? opt.Score : weight) : 0;
                ev.CorrectAnswerDisplay = string.Join(" | ", options.Where(o => o.IsCorrect).Select(o => o.Text));
                break;
            }
            case QuestionType.MultipleChoice:
            {
                var correct = options.Where(o => o.IsCorrect).ToList();
                var chosen = options.Where(o => selected.Contains(o.Id)).ToList();
                if (chosen.Count == 0) { ev.IsAnswered = false; ev.Score = 0; return ev; }
                var chosenCorrect = chosen.Where(o => o.IsCorrect).ToList();
                var chosenWrong = chosen.Where(o => !o.IsCorrect).ToList();
                ev.IsCorrect = chosenWrong.Count == 0 && chosenCorrect.Count == correct.Count;
                if (partial)
                {
                    var score = chosenCorrect.Sum(o => o.Score > 0 ? o.Score : weight) - negative * chosenWrong.Count;
                    ev.Score = Math.Clamp(score, 0, maxScore);
                }
                else ev.Score = ev.IsCorrect == true ? maxScore : 0;
                ev.CorrectAnswerDisplay = string.Join(" | ", correct.Select(o => o.Text));
                break;
            }
            case QuestionType.Numeric:
            case QuestionType.LinearScale:
            {
                if (ans.NumericValue == null) { ev.IsAnswered = false; ev.Score = 0; return ev; }
                if (qv.NumericAnswer == null)
                {
                    ev.RequiresManualReview = true;
                    ev.Score = 0;
                    return ev;
                }
                var tol = qv.NumericTolerance ?? 0m;
                ev.IsCorrect = Math.Abs(ans.NumericValue.Value - qv.NumericAnswer.Value) <= tol;
                ev.Score = ev.IsCorrect == true ? maxScore : 0;
                ev.CorrectAnswerDisplay = qv.NumericAnswer.Value.ToString("0.####") + (tol > 0 ? $" (± {tol:0.####})" : "");
                break;
            }
            case QuestionType.ShortText:
            case QuestionType.LongText:
            case QuestionType.Date:
            case QuestionType.Time:
            {
                var accepted = ParseStringArray(qv.AcceptedAnswersJson);
                if (accepted.Length == 0)
                {
                    ev.RequiresManualReview = true;
                    ev.Score = 0;
                    return ev;
                }
                var value = ans.Text?.Trim() ?? "";
                ev.IsCorrect = accepted.Any(a => string.Equals(a.Trim(), value, StringComparison.OrdinalIgnoreCase));
                ev.Score = ev.IsCorrect == true ? maxScore : 0;
                ev.CorrectAnswerDisplay = string.Join(" | ", accepted);
                break;
            }
            case QuestionType.Ranking:
            {
                var submitted = ParseGuidArray(ans.JsonValue);
                var correctOrder = options.OrderBy(o => o.Order).Select(o => o.Id).ToArray();
                if (submitted.Length == 0) { ev.IsAnswered = false; ev.Score = 0; return ev; }
                ev.IsCorrect = submitted.SequenceEqual(correctOrder);
                ev.Score = ev.IsCorrect == true ? maxScore : 0;
                ev.CorrectAnswerDisplay = string.Join(" → ", options.OrderBy(o => o.Order).Select(o => o.Text));
                break;
            }
            case QuestionType.Matrix:
            case QuestionType.MultiStatement:
            {
                var rows = qv.MatrixRows.OrderBy(r => r.Order).ToList();
                var map = ParseRowAnswers(ans.JsonValue); // rowId -> optionId
                var correctRows = 0;
                var answeredRows = 0;
                foreach (var row in rows)
                {
                    if (map.TryGetValue(row.Id, out var chosenOpt) && chosenOpt != Guid.Empty)
                    {
                        answeredRows++;
                        var ok = row.CorrectOptionId == null || row.CorrectOptionId == chosenOpt;
                        ev.MatrixRowResults[row.Id] = ok;
                        if (ok) correctRows++;
                    }
                }
                if (answeredRows == 0) { ev.IsAnswered = false; ev.Score = 0; return ev; }
                ev.IsCorrect = rows.Count > 0 && correctRows == rows.Count;
                // reduce max proportionally when not all rows were answered
                ev.MaxScore = rows.Count > 0 ? maxScore * answeredRows / rows.Count : maxScore;
                ev.Score = rows.Count > 0 ? Math.Round(maxScore * correctRows / rows.Count, 2) : 0;
                if (rows.Any(r => r.CorrectOptionId == null)) ev.RequiresManualReview = false;
                break;
            }
            default:
                // FileUpload and other non-gradable quiz types
                ev.RequiresManualReview = true;
                ev.Score = 0;
                break;
        }
        return ev;
    }

    private static bool HasValue(QuestionType type, AnswerInput a) => type switch
    {
        QuestionType.SingleChoice or QuestionType.MultipleChoice or QuestionType.Dropdown or QuestionType.RatingScale or QuestionType.TrueFalse or QuestionType.YesNo
            => (a.SelectedOptionIds?.Length ?? 0) > 0,
        QuestionType.ShortText or QuestionType.LongText or QuestionType.Date or QuestionType.Time => !string.IsNullOrWhiteSpace(a.Text),
        QuestionType.Numeric or QuestionType.LinearScale => a.NumericValue != null,
        QuestionType.Ranking => (a.JsonValue?.Length ?? 0) > 2,
        QuestionType.Matrix or QuestionType.MultiStatement => (a.JsonValue?.Length ?? 0) > 2,
        QuestionType.FileUpload => !string.IsNullOrWhiteSpace(a.JsonValue) || !string.IsNullOrWhiteSpace(a.Text),
        _ => false
    };

    public static string[] ParseStringArray(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return Array.Empty<string>();
        try { return JsonSerializer.Deserialize<string[]>(json) ?? Array.Empty<string>(); } catch { return Array.Empty<string>(); }
    }

    public static Guid[] ParseGuidArray(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return Array.Empty<Guid>();
        try { return JsonSerializer.Deserialize<Guid[]>(json) ?? Array.Empty<Guid>(); } catch { return Array.Empty<Guid>(); }
    }

    public static string[] ParseStringArrayPublic(string? json) => ParseStringArray(json);
    public static Guid[] ParseGuidArrayPublic(string? json) => ParseGuidArray(json);

    public static Dictionary<Guid, Guid> ParseRowAnswers(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try { return JsonSerializer.Deserialize<Dictionary<Guid, Guid>>(json) ?? new(); } catch { return new(); }
    }
}
