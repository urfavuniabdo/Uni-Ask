namespace UniAsk.Domain.Entities;

public class FileUpload : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string OriginalName { get; set; } = string.Empty;
    public string StoredPath { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public string Extension { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string Sha256 { get; set; } = string.Empty;
    /// <summary>form-asset | public-asset | import-document | answer-upload</summary>
    public string Purpose { get; set; } = "form-asset";
    public bool IsPublic { get; set; }
    public string ScanStatus { get; set; } = "NotScanned";
    public Guid? UploadedByUserId { get; set; }
}

public class ImportJob : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string Title { get; set; } = string.Empty;
    public ImportJobStatus Status { get; set; } = ImportJobStatus.Uploaded;
    public string? StatusMessage { get; set; }
    public string? Error { get; set; }
    public Guid? TargetFormId { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTime? CompletedAt { get; set; }
    public List<ImportedDocument> Documents { get; set; } = new();
    public List<ImportDraftQuestion> DraftQuestions { get; set; } = new();
}

public class ImportedDocument : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid ImportJobId { get; set; }
    public Guid FileUploadId { get; set; }
    public FileUpload? FileUpload { get; set; }
    public string OriginalName { get; set; } = string.Empty;
    public string MimeType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Extracted | Failed
    public string? Error { get; set; }
    public int? PageCount { get; set; }
    public DateTime? ExtractedAt { get; set; }
    public List<ExtractedContent> Contents { get; set; } = new();
}

public class ExtractedContent : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid ImportJobId { get; set; }
    public Guid DocumentId { get; set; }
    public string Location { get; set; } = string.Empty; // e.g. "Page 3" / "Sheet: Questions / Row 12"
    public int? PageNumber { get; set; }
    public string? SheetName { get; set; }
    public int Order { get; set; }
    public string RawText { get; set; } = string.Empty;
    public string? StructureJson { get; set; }
}

public class AiProcessingResult : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid ImportJobId { get; set; }
    public Guid? DocumentId { get; set; }
    public string Stage { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public string Model { get; set; } = string.Empty;
    public string? RawResponseJson { get; set; }
    public bool ParsedOk { get; set; }
    public decimal? Confidence { get; set; }
    public int? TokensIn { get; set; }
    public int? TokensOut { get; set; }
    public string? Error { get; set; }
}

public class ImportDraftQuestion : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid ImportJobId { get; set; }
    public Guid? DocumentId { get; set; }
    public string SourceLocation { get; set; } = string.Empty;
    public string OriginalText { get; set; } = string.Empty;
    public string? RawQuestionText { get; set; }
    public string CleanedText { get; set; } = string.Empty;
    public string? Description { get; set; }
    public QuestionType SuggestedType { get; set; } = QuestionType.SingleChoice;
    public QuestionType? FinalType { get; set; }
    public Difficulty SuggestedDifficulty { get; set; } = Difficulty.Medium;
    public Difficulty? FinalDifficulty { get; set; }
    public Guid? PrimaryCategoryId { get; set; }
    public string? SuggestedCategoryName { get; set; }
    public Guid? SuggestedCategoryId { get; set; }
    public string? SuggestedSubCategoryName { get; set; }
    public Guid? SuggestedSubCategoryId { get; set; }
    public string? SuggestedTagsJson { get; set; }
    public string? TagsJson { get; set; }
    public string? SecondaryCategoryIdsJson { get; set; }
    public decimal? NumericAnswer { get; set; }
    public decimal? NumericTolerance { get; set; }
    public decimal Confidence { get; set; }
    public bool NeedsReview { get; set; }
    public string? ReviewReason { get; set; }
    public ImportDraftStatus Status { get; set; } = ImportDraftStatus.Pending;
    public bool CategoryConfirmed { get; set; }
    public bool OptionsConfirmed { get; set; }
    public bool IsDuplicateCandidate { get; set; }
    public Guid? MergedIntoDraftId { get; set; }
    public bool AdminEdited { get; set; }
    public int Order { get; set; }
    public Guid? ApprovedByUserId { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public Guid? CreatedQuestionId { get; set; }
    public List<ImportDraftOption> Options { get; set; } = new();
}

public class ImportDraftOption : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid DraftQuestionId { get; set; }
    public string Text { get; set; } = string.Empty;
    public bool IsCorrect { get; set; }
    public decimal Score { get; set; }
    public int Order { get; set; }
    public bool IsAiSuggested { get; set; }
}

public class ImportApproval : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid ImportJobId { get; set; }
    public ImportApprovalStage Stage { get; set; }
    public string Decision { get; set; } = string.Empty;
    public Guid? UserId { get; set; }
    public string? Notes { get; set; }
}

public class AiProviderConfig : BaseEntity
{
    /// <summary>Null = platform default provider. Non-null = company specific override.</summary>
    public Guid? CompanyId { get; set; }
    public string Provider { get; set; } = "none"; // none | openai-compatible
    public string? BaseUrl { get; set; }
    public string? Model { get; set; }
    /// <summary>API key encrypted with ASP.NET Core Data Protection.</summary>
    public string? ApiKeyProtected { get; set; }
    public decimal Temperature { get; set; } = 0.1m;
    public int MaxTokens { get; set; } = 4000;
    public int TimeoutSeconds { get; set; } = 60;
    public int MaxRetries { get; set; } = 2;
    public bool IsEnabled { get; set; } = true;
}
