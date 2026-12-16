namespace UniAsk.Domain.Entities;

/// <summary>Identifiable participant record. Anonymous sessions never create rows here.</summary>
public class Participant : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string? FullName { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? EmployeeId { get; set; }
    public Guid? DepartmentId { get; set; }
    public bool IsDeleted { get; set; }
    public List<ParticipantFieldValue> FieldValues { get; set; } = new();
}

public class ParticipantFieldValue
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ParticipantId { get; set; }
    public Guid CompanyId { get; set; }
    public string FieldKey { get; set; } = string.Empty;
    public string? Value { get; set; }
}

public class FormSession : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid FormId { get; set; }
    public Guid FormVersionId { get; set; }
    public Guid? ParticipantId { get; set; }
    public Participant? Participant { get; set; }
    /// <summary>Opaque anonymous identifier; has no link to a person.</summary>
    public string? AnonymousId { get; set; }
    public Guid? DepartmentId { get; set; }
    /// <summary>Opaque bearer for public session endpoints (never the DB id).</summary>
    public string SessionToken { get; set; } = string.Empty;
    public SessionStatus Status { get; set; } = SessionStatus.InProgress;
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public DateTime LastActivityAt { get; set; } = DateTime.UtcNow;
    public DateTime? SubmittedAt { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public int? DurationSeconds { get; set; }
    public int TotalQuestions { get; set; }
    public int AnsweredQuestions { get; set; }
    public decimal CompletionPercent { get; set; }
    public int CurrentQuestionIndex { get; set; }
    public int AttemptNumber { get; set; } = 1;
    public string? IpAddress { get; set; }
    public string? Browser { get; set; }
    public string? DeviceType { get; set; }
    public string? TechnicalInfo { get; set; }
    public decimal? TotalScore { get; set; }
    public decimal? MaxScore { get; set; }
    public decimal? Percentage { get; set; }
    public bool? IsPassed { get; set; }
    public bool IsAnonymous => ParticipantId == null;
    public List<SessionAnswer> Answers { get; set; } = new();
    public List<SessionEvent> Events { get; set; } = new();
}

public class SessionAnswer : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid SessionId { get; set; }
    public Guid FormQuestionId { get; set; }
    public Guid QuestionVersionId { get; set; }
    public string? AnswerText { get; set; }
    public decimal? NumericValue { get; set; }
    public bool? BoolValue { get; set; }
    public DateTime? DateValue { get; set; }
    /// <summary>Structured answer for ranking / matrix / multi statement answers.</summary>
    public string? JsonValue { get; set; }
    public bool IsAnswered { get; set; }
    public decimal? Score { get; set; }
    public decimal? MaxScore { get; set; }
    public bool? IsCorrect { get; set; }
    public int CurrentVersionNumber { get; set; }
    public DateTime FirstAnsweredAt { get; set; } = DateTime.UtcNow;
    public DateTime LastAnsweredAt { get; set; } = DateTime.UtcNow;
    /// <summary>Seconds between the first time the question was displayed and the saved answer.</summary>
    public int? AnswerDurationSeconds { get; set; }
    public List<AnswerVersion> Versions { get; set; } = new();
    public List<AnswerChoice> Choices { get; set; } = new();
}

/// <summary>Append-only revision history. A row is never updated or deleted.</summary>
public class AnswerVersion
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CompanyId { get; set; }
    public Guid SessionAnswerId { get; set; }
    public Guid SessionId { get; set; }
    public Guid FormQuestionId { get; set; }
    public int VersionNumber { get; set; }
    public AnswerEventType EventType { get; set; }
    public string? AnswerText { get; set; }
    public decimal? NumericValue { get; set; }
    public bool? BoolValue { get; set; }
    public DateTime? DateValue { get; set; }
    public string? JsonValue { get; set; }
    public string? SelectedOptionIdsJson { get; set; }
    public string? DisplayValue { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Current selected options per answer, kept relationally for fast aggregation.</summary>
public class AnswerChoice
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CompanyId { get; set; }
    public Guid SessionAnswerId { get; set; }
    public Guid SessionId { get; set; }
    public Guid FormQuestionId { get; set; }
    public Guid QuestionOptionId { get; set; }
}

/// <summary>Append-only event log (high volume). Never updated or deleted by the application.</summary>
public class SessionEvent
{
    public long Id { get; set; }
    public Guid CompanyId { get; set; }
    public Guid SessionId { get; set; }
    public Guid? FormQuestionId { get; set; }
    public string Type { get; set; } = string.Empty;
    /// <summary>Flexible event payload (selected option text, validation message, ...).</summary>
    public string? DataJson { get; set; }
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;
}

/// <summary>Append-only administrative audit trail. CompanyId null = platform-wide action.</summary>
public class AuditLog
{
    public long Id { get; set; }
    public Guid? CompanyId { get; set; }
    public Guid? UserId { get; set; }
    public string? UserName { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? Summary { get; set; }
    public string? DetailsJson { get; set; }
    public string? IpAddress { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
