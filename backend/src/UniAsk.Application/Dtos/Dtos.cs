using UniAsk.Domain;

namespace UniAsk.Application.Dtos;

// ───────────────────────── Auth / Users ─────────────────────────
public record LoginRequest(string Email, string Password, Guid? CompanyId = null);
public record RefreshRequest(string RefreshToken);
public record CompanyMembershipDto(Guid CompanyId, string CompanyName, string CompanyCode, string? LogoUrl, string RoleKey, string RoleName, string Status);
public record UserInfoDto(Guid Id, string Email, string FullName, string? PhoneNumber, bool IsSuperAdmin, Guid? ActiveCompanyId, string? ActiveRoleKey, string[] Permissions, CompanyMembershipDto[] Companies, Guid? RestrictedFormId = null);
public record AuthResponse(string AccessToken, string RefreshToken, DateTime ExpiresAt, UserInfoDto User);

public record AssignmentDto(Guid CompanyId, string CompanyName, Guid RoleId, string RoleKey, string RoleName, bool IsActive, DateTime AssignedAt);
public record UserDto(Guid Id, string Email, string FullName, string? PhoneNumber, bool IsActive, bool IsSuperAdmin, DateTime CreatedAt, DateTime? LastLoginAt, AssignmentDto[] Assignments);
public record AssignmentRequest(Guid CompanyId, string RoleKey, bool IsActive = true);
public record UserUpsertRequest(string Email, string FullName, string? PhoneNumber, string? Password, bool IsActive = true, bool IsSuperAdmin = false, AssignmentRequest[]? Assignments = null);
public record RoleDto(Guid Id, string Key, string Name, string? Description, bool IsSystem, Guid? CompanyId, string[] Permissions);

// ───────────────────────── Companies ─────────────────────────
public record CompanyDto(Guid Id, string Name, string Code, string? Description, string? LogoUrl, string PrimaryColor, string SecondaryColor,
    string? ContactName, string? ContactEmail, string? ContactPhone, string Status, DateTime CreatedAt,
    int FormsCount, int UsersCount, int SessionsCount, Dictionary<string, string?> Settings);
public record CompanyUpsertRequest(string Name, string Code, string? Description, string? LogoUrl, string PrimaryColor, string SecondaryColor,
    string? ContactName, string? ContactEmail, string? ContactPhone);
public record PlatformStatsDto(int TotalCompanies, int ActiveCompanies, int SuspendedCompanies, int TotalAdmins, int TotalUsers,
    int TotalForms, int TotalQuizzes, int TotalSurveys, int TotalParticipants, int TotalSessions, int TotalResponses);

// ───────────────────────── Departments ─────────────────────────
public record DepartmentDto(Guid Id, string Name, string? Code, string? Description, bool IsActive, int ParticipantCount);
public record DepartmentUpsertRequest(string Name, string? Code, string? Description, bool IsActive = true);

// ───────────────────────── Categories / Tags ─────────────────────────
public record CategoryDto(Guid Id, Guid? ParentId, string Name, string? Description, string Color, string? Icon, decimal Weight,
    int SortOrder, bool IsActive, string? CustomFieldsJson, int QuestionCount, int ChildrenCount);
public record CategoryUpsertRequest(string Name, string? Description, Guid? ParentId, string Color, string? Icon, decimal Weight, int SortOrder, bool IsActive, string? CustomFieldsJson);
public record TagDto(Guid Id, string Name, string Color);

// ───────────────────────── Question bank ─────────────────────────
public record OptionDto(Guid? Id, string Text, string? Description, string? ImageUrl, int Order, decimal Score, bool IsCorrect, bool IsExclusive, string? Sentiment);
public record MatrixRowDto(Guid? Id, string Label, string? Description, int Order, Guid? CorrectOptionId);
public record QuestionCategoryDto(Guid CategoryId, string Name, string? Color, bool IsPrimary, decimal Weight);
public record QuestionTagDto(Guid Id, string Name, string Color);
public record QuestionDto(Guid Id, Guid? CurrentVersionId, bool IsArchived, Guid QuestionVersionId, string Title, string? Description, string? Instructions,
    string? ImageUrl, string? AttachmentUrl, string Type, string Difficulty, int? ExpectedSeconds, bool IsRequired, Guid? PrimaryCategoryId, string? PrimaryCategoryName,
    QuestionCategoryDto[] Categories, QuestionTagDto[] Tags, bool IsAiGenerated, bool IsApproved, int VersionNumber, OptionDto[] Options, MatrixRowDto[] MatrixRows,
    decimal? NumericAnswer, decimal? NumericTolerance, string[] AcceptedAnswers, int? ScaleMin, int? ScaleMax, string? ScaleMinLabel, string? ScaleMaxLabel,
    bool RandomizeOptions, string? ValidationJson, DateTime CreatedAt, DateTime? UpdatedAt, int UsageCount, Guid? SourceDocumentId);
public record OptionRequest(Guid? Id, string Text, string? Description, string? ImageUrl, decimal Score, bool IsCorrect, bool IsExclusive, string? Sentiment);
public record MatrixRowRequest(Guid? Id, string Label, string? Description, Guid? CorrectOptionId);
public record QuestionUpsertRequest(string Title, string? Description, string? Instructions, string? ImageUrl, string? AttachmentUrl, string Type, string Difficulty,
    int? ExpectedSeconds, bool IsRequired, Guid? PrimaryCategoryId, Guid[]? SecondaryCategoryIds, string[]? Tags, OptionRequest[]? Options, MatrixRowRequest[]? MatrixRows,
    decimal? NumericAnswer, decimal? NumericTolerance, string[]? AcceptedAnswers, int? ScaleMin, int? ScaleMax, string? ScaleMinLabel, string? ScaleMaxLabel,
    bool RandomizeOptions = false, string? ValidationJson = null);

// ───────────────────────── Forms / Builder ─────────────────────────
public record FormListItemDto(Guid Id, string Title, string? Description, string Type, string Status, string PublicToken, bool TokenEnabled, DateTime? TokenExpiresAt,
    int? MaxResponses, bool AllowMultipleAttempts, int ResponseCount, int StartedCount, int InProgressCount, DateTime? StartAt, DateTime? EndAt,
    DateTime? PublishedAt, int? CurrentVersionNumber, int DraftVersionNumber, DateTime CreatedAt, DateTime? UpdatedAt, bool HasUnpublishedChanges);
public record CreateFormRequest(string Title, string Type, string? Description);
public record StatusRequest(string Status);
public record BulkClassifyRequest(Guid[] QuestionIds, Guid? PrimaryCategoryId, Guid[]? SecondaryCategoryIds, string[]? AddTags);
public record MessageResponse(string Message);

public record FormListResult(FormListItemDto[] Items, int Total, int Page, int PageSize);

public record FormQuestionConditionDto(Guid? Id, Guid DependsOnFormQuestionId, string Operator, string? Value, bool HideWhenMatched);
public record FormQuestionDto(Guid? Id, Guid? SectionId, Guid? QuestionVersionId, Guid? BankQuestionId, int Order, bool IsRequired, decimal? ScoreOverride,
    bool? PartialScoring, decimal? NegativePerWrong, int? TimeLimitSeconds, bool ShuffleOptions, string? TitleOverride, string Title, string? Description, string? Instructions,
    string? ImageUrl, string? AttachmentUrl, string Type, string Difficulty, int? ExpectedSeconds, Guid? PrimaryCategoryId, Guid[]? SecondaryCategoryIds, string[]? Tags,
    OptionDto[] Options, MatrixRowDto[] MatrixRows, decimal? NumericAnswer, decimal? NumericTolerance, string[]? AcceptedAnswers, int? ScaleMin, int? ScaleMax,
    string? ScaleMinLabel, string? ScaleMaxLabel, bool RandomizeOptions, string? ValidationJson, FormQuestionConditionDto[] Conditions);

public record FormSectionDto(Guid? Id, string Title, string? Description, string? Instructions, int Order);
public record FormParticipantFieldDto(Guid? Id, string FieldKey, string Label, string Mode, bool IsCustom, int Order);
public record PerformanceLevelDto(string Name, decimal MinPercentage, decimal MaxPercentage, string Color, int Order);

public record FormBuilderDto(Guid Id, string Title, string? Description, string Type, string Status, string PublicToken, bool TokenEnabled, DateTime? TokenExpiresAt,
    int? MaxResponses, bool AllowMultipleAttempts, Guid? CurrentVersionId, Guid? WorkingVersionId, int WorkingVersionNumber, DateTime? PublishedAt, DateTime CreatedAt,
    string? CoverImageUrl, string? LogoUrl, string Theme, string PrimaryColor, string SecondaryColor, string BackgroundStyle, string FontFamily,
    string? WelcomeTitle, string? WelcomeMessage, string? CompletionTitle, string? CompletionMessage, string? ThankYouMessage, DateTime? StartAt, DateTime? EndAt,
    int? TotalTimeLimitMinutes, int? PerQuestionTimeLimitSeconds, bool ShowCountdown, bool AllowBackwardNavigation, bool AllowReview, bool AllowUnanswered,
    bool AutoSubmitOnTimeout, bool AllowResume, int? MaxAttempts, bool AllowAnswerEditing, bool RandomizeQuestions, bool RandomizeOptions, bool OneQuestionPerPage,
    bool ShowProgress, bool ShowQuestionNumbers, bool ShowResultsImmediately, bool ShowCorrectAnswers, bool ShowExplanations, bool AllowAnonymous, bool AllowEditAfterSubmit,
    decimal? PassingPercentage, bool AllowPartialScoring, decimal NegativePerWrong,
    FormSectionDto[] Sections, FormQuestionDto[] Questions, FormParticipantFieldDto[] ParticipantFields, PerformanceLevelDto[] PerformanceLevels);

public record FormBuilderSaveRequest(string Title, string? Description, string Type,
    string? CoverImageUrl, string? LogoUrl, string Theme, string PrimaryColor, string SecondaryColor, string BackgroundStyle, string FontFamily,
    string? WelcomeTitle, string? WelcomeMessage, string? CompletionTitle, string? CompletionMessage, string? ThankYouMessage, DateTime? StartAt, DateTime? EndAt,
    int? TotalTimeLimitMinutes, int? PerQuestionTimeLimitSeconds, bool ShowCountdown, bool AllowBackwardNavigation, bool AllowReview, bool AllowUnanswered,
    bool AutoSubmitOnTimeout, bool AllowResume, int? MaxAttempts, bool AllowAnswerEditing, bool RandomizeQuestions, bool RandomizeOptions, bool OneQuestionPerPage,
    bool ShowProgress, bool ShowQuestionNumbers, bool ShowResultsImmediately, bool ShowCorrectAnswers, bool ShowExplanations, bool AllowAnonymous, bool AllowEditAfterSubmit,
    decimal? PassingPercentage, bool AllowPartialScoring, decimal NegativePerWrong,
    FormSectionDto[] Sections, FormQuestionDto[] Questions, FormParticipantFieldDto[] ParticipantFields, PerformanceLevelDto[] PerformanceLevels);

public record FormLinkUpdateRequest(bool? TokenEnabled, DateTime? TokenExpiresAt, int? MaxResponses, bool? AllowMultipleAttempts);
public record PublishResultDto(bool Success, string[] Errors, string? PublicToken);

// ───────────────────────── Form sharing / public stats ─────────────────────────
public record FormShareDto(Guid FormId, string FormTitle, string FormType, string PublicToken, string StatsToken,
    string? ViewerUsername, string? ViewerPassword, DateTime? ViewerCreatedAt);
public record PublicOverviewDto(int TotalSessions, int CompletedSessions, int ActiveSessions, double CompletionRate,
    double AbandonmentRate, double AvgCompletionSeconds, double? AvgQuizScore, ParticipationPointDto[] ParticipationByDay);
public record PublicQuestionStatsDto(Guid FormQuestionId, string Title, string Type, int Views, int TotalAnswers,
    double? AvgResponseSeconds, DistributionItemDto[] Distribution, string? MostSelected, string? LeastSelected, MatrixRowStatsDto[]? Rows);
public record PublicFormStatsDto(string Title, string? Description, string Type, string Status, DateTime? PublishedAt,
    PublicOverviewDto Overview, PublicQuestionStatsDto[] Questions);
public record FormQuestionBriefDto(Guid Id, string Title, string Type, int Order);

// ───────────────────────── Public participation ─────────────────────────
public record PublicOptionDto(Guid Id, string Text, string? Description, string? ImageUrl);
public record PublicMatrixRowDto(Guid Id, string Label, string? Description);
public record PublicQuestionDto(Guid Id, int Order, Guid? SectionId, string Type, string Title, string? Description, string? Instructions, string? ImageUrl, string? AttachmentUrl,
    bool IsRequired, PublicOptionDto[] Options, PublicMatrixRowDto[] MatrixRows, int? ScaleMin, int? ScaleMax, string? ScaleMinLabel, string? ScaleMaxLabel,
    int? TimeLimitSeconds, string? ValidationJson, FormQuestionConditionDto[] Conditions, int? ExpectedSeconds);
public record PublicParticipantFieldDto(string FieldKey, string Label, string Mode, bool IsCustom, int Order);
public record PublicFormDto(string Token, string Title, string? Description, string Type, string? CoverImageUrl, string? LogoUrl, string Theme, string PrimaryColor,
    string SecondaryColor, string BackgroundStyle, string FontFamily, string? WelcomeTitle, string? WelcomeMessage, string? CompletionTitle, string? CompletionMessage,
    string? ThankYouMessage, DateTime? StartAt, DateTime? EndAt, int? TotalTimeLimitMinutes, int? PerQuestionTimeLimitSeconds, bool ShowCountdown, bool AllowAnonymous,
    bool AllowMultipleAttempts, bool AllowReview, bool AllowBackwardNavigation, bool OneQuestionPerPage, bool ShowProgress, bool ShowQuestionNumbers, bool AllowResume, int? MaxAttempts,
    PublicParticipantFieldDto[] ParticipantFields, DepartmentOptionDto[] Departments, FormSectionDto[] Sections, PublicQuestionDto[] Questions, string Availability, string? AvailabilityMessage);

public record DepartmentOptionDto(Guid Id, string Name);
public record StartSessionRequest(bool Anonymous, string? FullName, string? Phone, Guid? DepartmentId, string? EmployeeId, string? Email,
    Dictionary<string, string>? CustomFields, string? Browser, string? DeviceType, string? TechnicalInfo, string? ClientId = null);
public record StartSessionResponse(string SessionToken, bool Resumed, string Availability, PublicSessionStateDto State);
public record PublicAnswerStateDto(Guid FormQuestionId, bool IsAnswered, string? Text, decimal? NumericValue, bool? BoolValue, DateTime? DateValue, Guid[] SelectedOptionIds, string? JsonValue);
public record PublicResultDto(decimal TotalScore, decimal MaxScore, decimal Percentage, bool? IsPassed, string? PerformanceLevel, int CorrectCount, int IncorrectCount,
    int UnansweredCount, Dictionary<string, decimal>? CategoryPercentages, PublicQuestionResultDto[]? QuestionResults);
public record PublicQuestionResultDto(Guid FormQuestionId, bool IsAnswered, bool? IsCorrect, decimal? Score, decimal? MaxScore, string? CorrectAnswerDisplay, string? Explanation);
public record PublicSessionStateDto(string SessionToken, string Status, DateTime StartedAt, DateTime? SubmittedAt, DateTime? ExpiresAt, int? RemainingSeconds,
    int CurrentQuestionIndex, int TotalQuestions, int AnsweredQuestions, bool CanSubmit, PublicAnswerStateDto[] Answers, PublicResultDto? Result);
public record SaveAnswerRequest(string? Text, decimal? NumericValue, bool? BoolValue, DateTime? DateValue, Guid[]? SelectedOptionIds, string? JsonValue);
public record SaveAnswerResponse(bool Saved, int? RemainingSeconds, DateTime? ExpiresAt);
public record HeartbeatResponse(string Status, int? RemainingSeconds, bool Expired);
public record BatchEventItem(string Type, Guid? FormQuestionId, string? DataJson);
public record BatchEventsRequest(BatchEventItem[] Events);

// ───────────────────────── Admin sessions / live ─────────────────────────
public record SessionListItemDto(Guid Id, Guid FormId, string FormTitle, string FormType, string? ParticipantName, string? AnonymousId, bool IsAnonymous,
    string? DepartmentName, string Status, DateTime StartedAt, DateTime? SubmittedAt, int? DurationSeconds, decimal CompletionPercent,
    decimal? Score, decimal? MaxScore, decimal? Percentage, bool? IsPassed, int AnsweredQuestions, int TotalQuestions, int AttemptNumber);
public record PagedResult<T>(T[] Items, int Total, int Page, int PageSize);
public record SessionEventDto(long Id, string Type, Guid? FormQuestionId, string? QuestionTitle, string? DataJson, DateTime OccurredAt);
public record AnswerVersionDto(int VersionNumber, string EventType, string? DisplayValue, string? AnswerText, decimal? NumericValue, bool? BoolValue, string? SelectedOptionIdsJson, DateTime CreatedAt);
public record SessionAnswerDetailDto(Guid FormQuestionId, int Order, string QuestionTitle, string QuestionType, bool IsAnswered, string? DisplayValue, decimal? Score, decimal? MaxScore,
    bool? IsCorrect, DateTime? FirstAnsweredAt, DateTime? LastAnsweredAt, int? AnswerDurationSeconds, AnswerVersionDto[] Versions, string[] Categories);
public record ParticipantDetailDto(Guid? Id, string? FullName, string? Phone, string? Email, string? EmployeeId, Guid? DepartmentId, string? DepartmentName, Dictionary<string, string> CustomFields);
public record SessionResultDetailDto(decimal TotalScore, decimal MaxScore, decimal Percentage, bool? IsPassed, string? PerformanceLevel, int CorrectCount, int IncorrectCount,
    int UnansweredCount, bool RequiresManualReview, Dictionary<string, decimal> CategoryScores, Dictionary<string, decimal> DifficultyScores);
public record SessionDetailDto(Guid Id, Guid FormId, string FormTitle, string FormType, int FormVersionNumber, ParticipantDetailDto? Participant, string? AnonymousId, bool IsAnonymous,
    string? DepartmentName, string Status, DateTime StartedAt, DateTime? SubmittedAt, DateTime? ExpiresAt, DateTime LastActivityAt, int? DurationSeconds,
    decimal CompletionPercent, int TotalQuestions, int AnsweredQuestions, int AttemptNumber, decimal? Score, decimal? MaxScore, decimal? Percentage, bool? IsPassed,
    string? IpAddress, string? Browser, string? DeviceType, string? TechnicalInfo, SessionAnswerDetailDto[] Answers, SessionEventDto[] Events, SessionResultDetailDto? Result);

public record LiveStatsDto(int ActiveSessions, int StartedToday, int CompletedToday, int AbandonedToday, double AvgDurationSeconds, double CompletionRate,
    int AnswersLastHour, LiveActivityDto[] Recent);
public record LiveActivityDto(Guid SessionId, string FormTitle, string ParticipantLabel, bool IsAnonymous, string? DepartmentName, string EventType, string? QuestionTitle, DateTime At);

// ───────────────────────── Analytics ─────────────────────────
public record AnalyticsFilter(string? FormId, string? FormType, DateTime? From, DateTime? To, string? DepartmentId, string? CategoryId, string? Anonymous, string? Status);
public record OverviewDto(int TotalForms, int PublishedForms, int TotalParticipants, int TotalSessions, int CompletedSessions, int ActiveSessions,
    double CompletionRate, double AbandonmentRate, double AvgCompletionSeconds, double? AvgQuizScore, ParticipationPointDto[] ParticipationByDay, FormTypeStatDto[] ByType,
    int FinishedSessions = 0, int AbandonedSessions = 0, int ExpiredSessions = 0);
public record ParticipationPointDto(string Date, int Started, int Completed);
public record FormTypeStatDto(string Type, int Forms, int Sessions, int Completed);
public record DepartmentAnalyticsDto(Guid? DepartmentId, string DepartmentName, int Participants, int Sessions, int Completed, double? AvgQuizScore, double? AvgSurveyRating,
    double NegativeRate, double PositiveRate, int FlaggedAnswers, IssueStatDto[] TopIssues,
    int PositiveCount = 0, int NeutralCount = 0, int NegativeCount = 0);
public record IssueStatDto(string CategoryName, int Responses, double? AvgRating, double NegativeRate, double WeightedImpact, int NegativeCount = 0);
public record TrendPointDto(string Period, int Responses, double? AvgRating, double NegativeRate, int NegativeCount, double WeightedNegative);
public record CategoryAnalyticsDto(Guid CategoryId, string Name, Guid? ParentId, string Color, int Responses, double? AvgRating, double NegativeRate, double PositiveRate,
    string? MostCommonAnswer, double WeightedNegative, TrendPointDto[] Trend, DepartmentCategoryDto[] ByDepartment,
    int PositiveCount = 0, int NeutralCount = 0, int NegativeCount = 0);
public record DepartmentCategoryDto(string DepartmentName, int Responses, double? AvgRating, double NegativeRate,
    int PositiveCount = 0, int NeutralCount = 0, int NegativeCount = 0);
public record QuestionAnalyticsDto(Guid FormQuestionId, string Title, string Type, int Views, int TotalAnswers, int AnswerChanges, double? AvgResponseSeconds,
    int AbandonedAfterView, DistributionItemDto[] Distribution, string? MostSelected, string? LeastSelected, DepartmentQuestionDto[] ByDepartment, string FormTitle, MatrixRowStatsDto[]? Rows);
public record DistributionItemDto(string Label, int Count, double Percent);
/// <summary>Per-row answer distribution for Matrix / MultiStatement questions.</summary>
public record MatrixRowStatsDto(string Label, DistributionItemDto[] Distribution, string? MostSelected, string? LeastSelected);
public record DepartmentQuestionDto(string DepartmentName, int Answers, double? AvgNumeric, Dictionary<string, int> OptionCounts);
public record CompanyComparisonDto(Guid CompanyId, string CompanyName, string Status, int Forms, int Sessions, int Completed, double CompletionRate,
    double? AvgQuizScore, double? AvgSurveyRating, double NegativeRate, int Participants, int NegativeCount = 0, int SentimentTotal = 0);
public record EmergingIssueDto(string CategoryName, int RecentNegative, int PreviousNegative, double GrowthPercent, double WeightedImpact);

// ───────────────────────── AI Import ─────────────────────────
public record ImportJobListItemDto(Guid Id, string Title, string Status, string? StatusMessage, string? Error, int DocumentsCount, int DraftsCount,
    int ApprovedDrafts, int PendingDrafts, DateTime CreatedAt, DateTime? CompletedAt);
public record ImportedDocumentDto(Guid Id, string OriginalName, string MimeType, long SizeBytes, string Status, string? Error, int? PageCount,
    ExtractedPreviewDto[] ExtractedContents);
public record ExtractedPreviewDto(Guid Id, string Location, string RawText, string? StructureJson);
public record ImportDraftOptionDto(Guid Id, string Text, bool IsCorrect, decimal Score, int Order, bool IsAiSuggested);
public record ImportDraftDto(Guid Id, Guid? DocumentId, string SourceLocation, string OriginalText, string? RawQuestionText, string CleanedText, string? Description,
    string SuggestedType, string? FinalType, string SuggestedDifficulty, string? FinalDifficulty, Guid? PrimaryCategoryId, string? SuggestedCategoryName, Guid? SuggestedCategoryId,
    string? SuggestedSubCategoryName, Guid? SuggestedSubCategoryId, string[] SuggestedTags, string[] Tags, Guid[] SecondaryCategoryIds, decimal Confidence, bool NeedsReview,
    string? ReviewReason, string Status, bool CategoryConfirmed, bool OptionsConfirmed, bool IsDuplicateCandidate, Guid? MergedIntoDraftId, bool AdminEdited, int Order,
    ImportDraftOptionDto[] Options, Guid? CreatedQuestionId, decimal? NumericAnswer, decimal? NumericTolerance);
public record ImportJobDetailDto(Guid Id, string Title, string Status, string? StatusMessage, string? Error, Guid? TargetFormId, DateTime CreatedAt, DateTime? CompletedAt,
    ImportedDocumentDto[] Documents, ImportDraftDto[] Drafts, ImportApprovalDto[] Approvals, string[] AllowedNextActions);
public record ImportApprovalDto(Guid Id, string Stage, string Decision, string? Notes, Guid? UserId, DateTime CreatedAt);
public record ImportDraftUpdateRequest(string? CleanedText, string? Description, string? Type, string? Difficulty, Guid? PrimaryCategoryId, Guid[]? SecondaryCategoryIds,
    string[]? Tags, ImportDraftOptionRequest[]? Options, bool? IsDuplicateCandidate, decimal? NumericAnswer = null, decimal? NumericTolerance = null);
public record ImportDraftOptionRequest(string? Id, string Text, bool IsCorrect, decimal Score, int Order);
public record CategoryAssignmentItem(Guid DraftId, Guid? PrimaryCategoryId, Guid[]? SecondaryCategoryIds, string[]? Tags);
public record ConfirmCategoriesRequest(CategoryAssignmentItem[] Items, bool ApproveAllPending = false);
public record MergeDraftsRequest(Guid IntoDraftId);
public record SplitDraftRequest(string NewCleanedText, string? NewDescription, Guid? NewPrimaryCategoryId);
public record FinalizeImportRequest(bool SaveToBank, Guid? FormId, string? FormTitle, string? FormType, bool AddAllApproved = true);
public record FinalizeImportResultDto(int CreatedQuestions, Guid? FormId, string Message);

public record AiSettingsDto(string Provider, string? BaseUrl, string? Model, bool HasApiKey, decimal Temperature, int MaxTokens, int TimeoutSeconds, int MaxRetries, bool IsEnabled);
public record AiSettingsUpdateRequest(string Provider, string? BaseUrl, string? Model, string? ApiKey, decimal Temperature, int MaxTokens, int TimeoutSeconds, int MaxRetries, bool IsEnabled);
