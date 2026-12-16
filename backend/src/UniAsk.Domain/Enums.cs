namespace UniAsk.Domain;

public enum FormType { Quiz = 1, Survey = 2 }

public enum FormStatus { Draft = 0, Scheduled = 1, Published = 2, Paused = 3, Closed = 4, Archived = 5 }

public enum QuestionType
{
    SingleChoice = 1, MultipleChoice = 2, TrueFalse = 3, ShortText = 4, LongText = 5,
    Numeric = 6, RatingScale = 7, LinearScale = 8, YesNo = 9, Dropdown = 10,
    Date = 11, Time = 12, FileUpload = 13, Ranking = 14, Matrix = 15, MultiStatement = 16
}

public enum FieldMode { Disabled = 0, Optional = 1, Required = 2 }

public enum SessionStatus { InProgress = 0, Submitted = 1, Expired = 2, Abandoned = 3 }

public enum AnswerEventType { Answered = 1, Modified = 2, Cleared = 3 }

public enum CompanyStatus { Active = 0, Suspended = 1, Archived = 2 }

public enum Difficulty { Easy = 1, Medium = 2, Hard = 3 }

public enum Sentiment { Negative = -1, Neutral = 0, Positive = 1 }

public enum ImportJobStatus
{
    Uploaded = 0, Processing = 1, Extracting = 2, Cleaning = 3, Categorizing = 4,
    AwaitingQuestionApproval = 5, AwaitingCategoryApproval = 6,
    AwaitingAnswerConfiguration = 7, AwaitingFinalReview = 8, Completed = 9, Failed = 10
}

public enum ImportDraftStatus { Pending = 0, Approved = 1, Rejected = 2, Merged = 3 }

public enum ImportApprovalStage { QuestionApproval = 1, CategoryApproval = 2, AnswerConfiguration = 3, FinalReview = 4 }

public enum ConditionOperator { Equals = 1, NotEquals = 2, Contains = 3, GreaterThan = 4, LessThan = 5, IsAnswered = 6, IsNotAnswered = 7 }

/// <summary>Fixed, append-only session event types. Stored as string in SessionEvents.</summary>
public static class SessionEventTypes
{
    public const string SessionCreated = "SessionCreated";
    public const string FormOpened = "FormOpened";
    public const string IntroductionViewed = "IntroductionViewed";
    public const string ParticipantInfoEntered = "ParticipantInfoEntered";
    public const string FormStarted = "FormStarted";
    public const string QuestionDisplayed = "QuestionDisplayed";
    public const string QuestionAnswered = "QuestionAnswered";
    public const string AnswerModified = "AnswerModified";
    public const string AnswerCleared = "AnswerCleared";
    public const string NavigatedNext = "NavigatedNext";
    public const string NavigatedPrevious = "NavigatedPrevious";
    public const string SectionOpened = "SectionOpened";
    public const string FileUploaded = "FileUploaded";
    public const string FormPaused = "FormPaused";
    public const string FormResumed = "FormResumed";
    public const string FormSubmitted = "FormSubmitted";
    public const string TimerExpired = "TimerExpired";
    public const string SessionAbandoned = "SessionAbandoned";
    public const string ValidationError = "ValidationError";
    public const string ConnectionInterrupted = "ConnectionInterrupted";
    public const string SessionCompleted = "SessionCompleted";
}

public static class StandardParticipantFields
{
    public const string FullName = "FullName";
    public const string Phone = "Phone";
    public const string Department = "Department";
    public const string EmployeeId = "EmployeeId";
    public const string Email = "Email";
    public static readonly string[] All = { FullName, Phone, Department, EmployeeId, Email };
}
