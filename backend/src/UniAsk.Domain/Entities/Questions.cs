namespace UniAsk.Domain.Entities;

/// <summary>Reusable question in the question bank. Edits create new immutable QuestionVersion rows.</summary>
public class Question : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid? CurrentVersionId { get; set; }
    public bool IsArchived { get; set; }
    public bool IsDeleted { get; set; }
    public Guid? SourceDocumentId { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public List<QuestionVersion> Versions { get; set; } = new();
}

public class QuestionVersion : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid QuestionId { get; set; }
    public Question? Question { get; set; }
    public int VersionNumber { get; set; } = 1;
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Instructions { get; set; }
    public string? ImageUrl { get; set; }
    public string? AttachmentUrl { get; set; }
    public QuestionType Type { get; set; }
    public Difficulty Difficulty { get; set; } = Difficulty.Medium;
    public int? ExpectedSeconds { get; set; }
    public bool IsRequired { get; set; }
    public Guid? PrimaryCategoryId { get; set; }
    public Category? PrimaryCategory { get; set; }
    public string? TagsText { get; set; }
    /// <summary>AI generated content stays flagged until an administrator approves it.</summary>
    public bool IsAiGenerated { get; set; }
    public bool IsApproved { get; set; } = true;

    // Type specific configuration
    public decimal? NumericAnswer { get; set; }
    public decimal? NumericTolerance { get; set; }
    /// <summary>Accepted text answers for exact-match text grading (JSON string array).</summary>
    public string? AcceptedAnswersJson { get; set; }
    public int? ScaleMin { get; set; }
    public int? ScaleMax { get; set; }
    public string? ScaleMinLabel { get; set; }
    public string? ScaleMaxLabel { get; set; }
    public bool RandomizeOptions { get; set; }
    /// <summary>Custom validation rules (min/max length, regex, max file size ...) — flexible metadata.</summary>
    public string? ValidationJson { get; set; }

    public List<QuestionOption> Options { get; set; } = new();
    public List<MatrixRow> MatrixRows { get; set; } = new();
    public List<QuestionCategory> Categories { get; set; } = new();
    public List<QuestionTag> QuestionTags { get; set; } = new();
}

public class QuestionOption : BaseEntity
{
    public Guid QuestionVersionId { get; set; }
    public string Text { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public int Order { get; set; }
    /// <summary>Score earned when this option is used in quiz grading.</summary>
    public decimal Score { get; set; }
    public bool IsCorrect { get; set; }
    /// <summary>Mutually exclusive option (e.g. "None of the above").</summary>
    public bool IsExclusive { get; set; }
    /// <summary>Survey sentiment classification used by analytics (Negative/Neutral/Positive).</summary>
    public Sentiment? Sentiment { get; set; }
}

/// <summary>Rows for Matrix / Multiple-Statements questions (options act as columns).</summary>
public class MatrixRow : BaseEntity
{
    public Guid QuestionVersionId { get; set; }
    public string Label { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Order { get; set; }
    /// <summary>Optional correct column (option id) for quiz matrix grading.</summary>
    public Guid? CorrectOptionId { get; set; }
}

/// <summary>Question-to-category relationship. Supports one primary category and many secondary categories with weights.</summary>
public class QuestionCategory
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid QuestionVersionId { get; set; }
    public Guid CategoryId { get; set; }
    public Category? Category { get; set; }
    public bool IsPrimary { get; set; }
    public decimal Weight { get; set; } = 1m;
}

public class QuestionTag
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid QuestionVersionId { get; set; }
    public Guid TagId { get; set; }
    public Tag? Tag { get; set; }
}
