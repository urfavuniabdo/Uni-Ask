namespace UniAsk.Domain.Entities;

public class Form : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public FormType Type { get; set; } = FormType.Survey;
    public FormStatus Status { get; set; } = FormStatus.Draft;
    /// <summary>Unguessable public token used in /forms/{token}. Never expose the DB id publicly.</summary>
    public string PublicToken { get; set; } = string.Empty;
    public bool TokenEnabled { get; set; } = true;
    public DateTime? TokenExpiresAt { get; set; }
    public int? MaxResponses { get; set; }
    public bool AllowMultipleAttempts { get; set; } = false;
    public DateTime? PublishedAt { get; set; }
    /// <summary>Opaque token for the public read-only statistics page of this form.</summary>
    public string StatsToken { get; set; } = string.Empty;
    /// <summary>Dedicated viewer account limited to this form (stats + responses only).</summary>
    public string? ViewerUsername { get; set; }
    public string? ViewerPassword { get; set; }
    public Guid? ViewerUserId { get; set; }
    public DateTime? ViewerCreatedAt { get; set; }
    public Guid? CurrentVersionId { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public bool IsDeleted { get; set; }
    public List<FormVersion> Versions { get; set; } = new();
}

/// <summary>Immutable snapshot of the form configuration. Submissions always reference a FormVersion, never the live draft.</summary>
public class FormVersion : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid FormId { get; set; }
    public Form? Form { get; set; }
    public int VersionNumber { get; set; } = 1;

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? CoverImageUrl { get; set; }
    public string? LogoUrl { get; set; }
    public string Theme { get; set; } = "default";
    public string PrimaryColor { get; set; } = "#2563eb";
    public string SecondaryColor { get; set; } = "#f97316";
    public string BackgroundStyle { get; set; } = "waves";
    public string FontFamily { get; set; } = "IBM Plex Sans Arabic";
    public string? WelcomeTitle { get; set; }
    public string? WelcomeMessage { get; set; }
    public string? CompletionTitle { get; set; }
    public string? CompletionMessage { get; set; }
    public string? ThankYouMessage { get; set; }
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }

    // Time configuration
    public int? TotalTimeLimitMinutes { get; set; }
    public int? PerQuestionTimeLimitSeconds { get; set; }
    public bool ShowCountdown { get; set; } = true;
    public bool AllowBackwardNavigation { get; set; } = true;
    public bool AllowReview { get; set; } = true;
    public bool AllowUnanswered { get; set; } = false;
    public bool AutoSubmitOnTimeout { get; set; } = true;
    public bool AllowResume { get; set; } = true;
    public int? MaxAttempts { get; set; }
    public bool AllowAnswerEditing { get; set; } = true;

    // Layout / behaviour
    public bool RandomizeQuestions { get; set; }
    public bool RandomizeOptions { get; set; }
    public bool OneQuestionPerPage { get; set; } = true;
    public bool ShowProgress { get; set; } = true;
    public bool ShowQuestionNumbers { get; set; } = true;
    public bool ShowResultsImmediately { get; set; } = false;
    public bool ShowCorrectAnswers { get; set; } = false;
    public bool ShowExplanations { get; set; } = false;
    public bool AllowAnonymous { get; set; } = true;
    public bool AllowEditAfterSubmit { get; set; } = false;

    // Quiz evaluation settings
    public decimal? PassingPercentage { get; set; }
    public bool AllowPartialScoring { get; set; } = true;
    public decimal NegativePerWrong { get; set; } = 0m;

    public List<FormSection> Sections { get; set; } = new();
    public List<FormQuestion> Questions { get; set; } = new();
    public List<FormParticipantField> ParticipantFields { get; set; } = new();
    public List<PerformanceLevel> PerformanceLevels { get; set; } = new();
}

public class FormSection : BaseEntity
{
    public Guid FormVersionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Instructions { get; set; }
    public int Order { get; set; }
}

public class FormQuestion : BaseEntity
{
    public Guid FormVersionId { get; set; }
    public Guid? SectionId { get; set; }
    public Guid QuestionVersionId { get; set; }
    public QuestionVersion? QuestionVersion { get; set; }
    public int Order { get; set; }
    public bool IsRequired { get; set; }
    /// <summary>Optional question weight override. When null, option scores / default 1 are used.</summary>
    public decimal? ScoreOverride { get; set; }
    public bool? PartialScoring { get; set; }
    public decimal? NegativePerWrong { get; set; }
    public int? TimeLimitSeconds { get; set; }
    public bool ShuffleOptions { get; set; }
    /// <summary>Admin override of the question title inside this form (version keeps original).</summary>
    public string? TitleOverride { get; set; }
    public List<FormQuestionCondition> Conditions { get; set; } = new();
}

public class FormQuestionCondition : BaseEntity
{
    public Guid FormQuestionId { get; set; }
    public Guid DependsOnFormQuestionId { get; set; }
    public ConditionOperator Operator { get; set; }
    public string? Value { get; set; }
    /// <summary>When true the condition hides the question when it matches; otherwise it shows it.</summary>
    public bool HideWhenMatched { get; set; }
}

public class FormParticipantField : BaseEntity
{
    public Guid FormVersionId { get; set; }
    public string FieldKey { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public FieldMode Mode { get; set; } = FieldMode.Optional;
    public bool IsCustom { get; set; }
    public int Order { get; set; }
    public bool IsRequiredForAnonymous { get; set; }
}

public class PerformanceLevel : BaseEntity
{
    public Guid FormVersionId { get; set; }
    public string Name { get; set; } = string.Empty;
    public decimal MinPercentage { get; set; }
    public decimal MaxPercentage { get; set; } = 100m;
    public string Color { get; set; } = "#2563eb";
    public int Order { get; set; }
}
