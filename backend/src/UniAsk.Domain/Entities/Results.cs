namespace UniAsk.Domain.Entities;

public class QuizResult : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid SessionId { get; set; }
    public Guid FormVersionId { get; set; }
    public decimal TotalScore { get; set; }
    public decimal MaxScore { get; set; }
    public decimal Percentage { get; set; }
    public int CorrectCount { get; set; }
    public int IncorrectCount { get; set; }
    public int UnansweredCount { get; set; }
    public bool IsPassed { get; set; }
    public string? PerformanceLevelName { get; set; }
    public int? PerformanceLevelOrder { get; set; }
    public string? CategoryScoresJson { get; set; }
    public string? DifficultyScoresJson { get; set; }
    public bool RequiresManualReview { get; set; }
    public DateTime EvaluatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Survey aggregate. Surveys are never graded as right or wrong.</summary>
public class SurveyResult : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid SessionId { get; set; }
    public Guid FormVersionId { get; set; }
    public int TotalAnswers { get; set; }
    public int NumericAnswerCount { get; set; }
    public decimal? AverageNumeric { get; set; }
    public int PositiveCount { get; set; }
    public int NeutralCount { get; set; }
    public int NegativeCount { get; set; }
    public DateTime EvaluatedAt { get; set; } = DateTime.UtcNow;
}
