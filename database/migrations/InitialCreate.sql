IF OBJECT_ID(N'[__EFMigrationsHistory]') IS NULL
BEGIN
    CREATE TABLE [__EFMigrationsHistory] (
        [MigrationId] nvarchar(150) NOT NULL,
        [ProductVersion] nvarchar(32) NOT NULL,
        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
    );
END;
GO

BEGIN TRANSACTION;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AiProcessingResults] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ImportJobId] uniqueidentifier NOT NULL,
        [DocumentId] uniqueidentifier NULL,
        [Stage] nvarchar(max) NOT NULL,
        [Provider] nvarchar(max) NOT NULL,
        [Model] nvarchar(max) NOT NULL,
        [RawResponseJson] nvarchar(max) NULL,
        [ParsedOk] bit NOT NULL,
        [Confidence] decimal(18,4) NULL,
        [TokensIn] int NULL,
        [TokensOut] int NULL,
        [Error] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_AiProcessingResults] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AiProviderConfigs] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NULL,
        [Provider] nvarchar(60) NOT NULL,
        [BaseUrl] nvarchar(max) NULL,
        [Model] nvarchar(max) NULL,
        [ApiKeyProtected] nvarchar(max) NULL,
        [Temperature] decimal(18,4) NOT NULL,
        [MaxTokens] int NOT NULL,
        [TimeoutSeconds] int NOT NULL,
        [MaxRetries] int NOT NULL,
        [IsEnabled] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_AiProviderConfigs] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetRoles] (
        [Id] uniqueidentifier NOT NULL,
        [Description] nvarchar(500) NULL,
        [Name] nvarchar(256) NULL,
        [NormalizedName] nvarchar(256) NULL,
        [ConcurrencyStamp] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetRoles] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetUsers] (
        [Id] uniqueidentifier NOT NULL,
        [FullName] nvarchar(200) NOT NULL,
        [IsActive] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [LastLoginAt] datetime2 NULL,
        [UserName] nvarchar(256) NULL,
        [NormalizedUserName] nvarchar(256) NULL,
        [Email] nvarchar(256) NULL,
        [NormalizedEmail] nvarchar(256) NULL,
        [EmailConfirmed] bit NOT NULL,
        [PasswordHash] nvarchar(max) NULL,
        [SecurityStamp] nvarchar(max) NULL,
        [ConcurrencyStamp] nvarchar(max) NULL,
        [PhoneNumber] nvarchar(max) NULL,
        [PhoneNumberConfirmed] bit NOT NULL,
        [TwoFactorEnabled] bit NOT NULL,
        [LockoutEnd] datetimeoffset NULL,
        [LockoutEnabled] bit NOT NULL,
        [AccessFailedCount] int NOT NULL,
        CONSTRAINT [PK_AspNetUsers] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AuditLogs] (
        [Id] bigint NOT NULL IDENTITY,
        [CompanyId] uniqueidentifier NULL,
        [UserId] uniqueidentifier NULL,
        [UserName] nvarchar(200) NULL,
        [Action] nvarchar(120) NOT NULL,
        [EntityType] nvarchar(max) NULL,
        [EntityId] nvarchar(max) NULL,
        [Summary] nvarchar(max) NULL,
        [DetailsJson] nvarchar(max) NULL,
        [IpAddress] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AuditLogs] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Categories] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ParentId] uniqueidentifier NULL,
        [Name] nvarchar(150) NOT NULL,
        [Description] nvarchar(max) NULL,
        [Color] nvarchar(20) NOT NULL,
        [Icon] nvarchar(60) NULL,
        [Weight] decimal(18,4) NOT NULL,
        [SortOrder] int NOT NULL,
        [IsActive] bit NOT NULL,
        [IsDeleted] bit NOT NULL,
        [CustomFieldsJson] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Categories] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Categories_Categories_ParentId] FOREIGN KEY ([ParentId]) REFERENCES [Categories] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Companies] (
        [Id] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [Code] nvarchar(50) NOT NULL,
        [Description] nvarchar(max) NULL,
        [LogoUrl] nvarchar(max) NULL,
        [PrimaryColor] nvarchar(20) NOT NULL,
        [SecondaryColor] nvarchar(20) NOT NULL,
        [ContactName] nvarchar(max) NULL,
        [ContactEmail] nvarchar(max) NULL,
        [ContactPhone] nvarchar(max) NULL,
        [Status] int NOT NULL,
        [IsDeleted] bit NOT NULL,
        [ArchivedAt] datetime2 NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Companies] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [CompanyRoles] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NULL,
        [Key] nvarchar(60) NOT NULL,
        [Name] nvarchar(120) NOT NULL,
        [Description] nvarchar(max) NULL,
        [IsSystem] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_CompanyRoles] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Departments] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [Name] nvarchar(150) NOT NULL,
        [Code] nvarchar(40) NULL,
        [Description] nvarchar(max) NULL,
        [IsActive] bit NOT NULL,
        [IsDeleted] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Departments] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FileUploads] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [OriginalName] nvarchar(300) NOT NULL,
        [StoredPath] nvarchar(500) NOT NULL,
        [ContentType] nvarchar(max) NOT NULL,
        [Extension] nvarchar(20) NOT NULL,
        [SizeBytes] bigint NOT NULL,
        [Sha256] nvarchar(64) NOT NULL,
        [Purpose] nvarchar(450) NOT NULL,
        [IsPublic] bit NOT NULL,
        [ScanStatus] nvarchar(max) NOT NULL,
        [UploadedByUserId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FileUploads] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Forms] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Description] nvarchar(max) NULL,
        [Type] int NOT NULL,
        [Status] int NOT NULL,
        [PublicToken] nvarchar(64) NOT NULL,
        [TokenEnabled] bit NOT NULL,
        [TokenExpiresAt] datetime2 NULL,
        [MaxResponses] int NULL,
        [AllowMultipleAttempts] bit NOT NULL,
        [PublishedAt] datetime2 NULL,
        [CurrentVersionId] uniqueidentifier NULL,
        [CreatedByUserId] uniqueidentifier NULL,
        [IsDeleted] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Forms] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ImportApprovals] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ImportJobId] uniqueidentifier NOT NULL,
        [Stage] int NOT NULL,
        [Decision] nvarchar(max) NOT NULL,
        [UserId] uniqueidentifier NULL,
        [Notes] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ImportApprovals] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ImportJobs] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Status] int NOT NULL,
        [StatusMessage] nvarchar(max) NULL,
        [Error] nvarchar(max) NULL,
        [TargetFormId] uniqueidentifier NULL,
        [CreatedByUserId] uniqueidentifier NULL,
        [CompletedAt] datetime2 NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ImportJobs] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Participants] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [FullName] nvarchar(200) NULL,
        [Phone] nvarchar(40) NULL,
        [Email] nvarchar(200) NULL,
        [EmployeeId] nvarchar(60) NULL,
        [DepartmentId] uniqueidentifier NULL,
        [IsDeleted] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Participants] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Questions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [CurrentVersionId] uniqueidentifier NULL,
        [IsArchived] bit NOT NULL,
        [IsDeleted] bit NOT NULL,
        [SourceDocumentId] uniqueidentifier NULL,
        [CreatedByUserId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Questions] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [QuizResults] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [TotalScore] decimal(18,4) NOT NULL,
        [MaxScore] decimal(18,4) NOT NULL,
        [Percentage] decimal(18,4) NOT NULL,
        [CorrectCount] int NOT NULL,
        [IncorrectCount] int NOT NULL,
        [UnansweredCount] int NOT NULL,
        [IsPassed] bit NOT NULL,
        [PerformanceLevelName] nvarchar(max) NULL,
        [PerformanceLevelOrder] int NULL,
        [CategoryScoresJson] nvarchar(max) NULL,
        [DifficultyScoresJson] nvarchar(max) NULL,
        [RequiresManualReview] bit NOT NULL,
        [EvaluatedAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_QuizResults] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [RefreshTokens] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [TokenHash] nvarchar(128) NOT NULL,
        [ExpiresAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [RevokedAt] datetime2 NULL,
        [ReplacedByTokenHash] nvarchar(max) NULL,
        CONSTRAINT [PK_RefreshTokens] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [SurveyResults] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [TotalAnswers] int NOT NULL,
        [NumericAnswerCount] int NOT NULL,
        [AverageNumeric] decimal(18,4) NULL,
        [PositiveCount] int NOT NULL,
        [NeutralCount] int NOT NULL,
        [NegativeCount] int NOT NULL,
        [EvaluatedAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_SurveyResults] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [Tags] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [Name] nvarchar(80) NOT NULL,
        [Color] nvarchar(20) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_Tags] PRIMARY KEY ([Id])
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetRoleClaims] (
        [Id] int NOT NULL IDENTITY,
        [RoleId] uniqueidentifier NOT NULL,
        [ClaimType] nvarchar(max) NULL,
        [ClaimValue] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetRoleClaims] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AspNetRoleClaims_AspNetRoles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [AspNetRoles] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetUserClaims] (
        [Id] int NOT NULL IDENTITY,
        [UserId] uniqueidentifier NOT NULL,
        [ClaimType] nvarchar(max) NULL,
        [ClaimValue] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetUserClaims] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AspNetUserClaims_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetUserLogins] (
        [LoginProvider] nvarchar(450) NOT NULL,
        [ProviderKey] nvarchar(450) NOT NULL,
        [ProviderDisplayName] nvarchar(max) NULL,
        [UserId] uniqueidentifier NOT NULL,
        CONSTRAINT [PK_AspNetUserLogins] PRIMARY KEY ([LoginProvider], [ProviderKey]),
        CONSTRAINT [FK_AspNetUserLogins_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetUserRoles] (
        [UserId] uniqueidentifier NOT NULL,
        [RoleId] uniqueidentifier NOT NULL,
        CONSTRAINT [PK_AspNetUserRoles] PRIMARY KEY ([UserId], [RoleId]),
        CONSTRAINT [FK_AspNetUserRoles_AspNetRoles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [AspNetRoles] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_AspNetUserRoles_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AspNetUserTokens] (
        [UserId] uniqueidentifier NOT NULL,
        [LoginProvider] nvarchar(450) NOT NULL,
        [Name] nvarchar(450) NOT NULL,
        [Value] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetUserTokens] PRIMARY KEY ([UserId], [LoginProvider], [Name]),
        CONSTRAINT [FK_AspNetUserTokens_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [CompanySettings] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [Key] nvarchar(100) NOT NULL,
        [Value] nvarchar(4000) NULL,
        CONSTRAINT [PK_CompanySettings] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CompanySettings_Companies_CompanyId] FOREIGN KEY ([CompanyId]) REFERENCES [Companies] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [RolePermissions] (
        [Id] uniqueidentifier NOT NULL,
        [RoleId] uniqueidentifier NOT NULL,
        [Permission] nvarchar(80) NOT NULL,
        CONSTRAINT [PK_RolePermissions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_RolePermissions_CompanyRoles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [CompanyRoles] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [UserCompanyAssignments] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [RoleId] uniqueidentifier NOT NULL,
        [IsActive] bit NOT NULL,
        [AssignedByUserId] uniqueidentifier NULL,
        [AssignedAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_UserCompanyAssignments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_UserCompanyAssignments_AspNetUsers_UserId] FOREIGN KEY ([UserId]) REFERENCES [AspNetUsers] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_UserCompanyAssignments_CompanyRoles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [CompanyRoles] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormVersions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [FormId] uniqueidentifier NOT NULL,
        [VersionNumber] int NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Description] nvarchar(max) NULL,
        [CoverImageUrl] nvarchar(max) NULL,
        [LogoUrl] nvarchar(max) NULL,
        [Theme] nvarchar(max) NOT NULL,
        [PrimaryColor] nvarchar(max) NOT NULL,
        [SecondaryColor] nvarchar(max) NOT NULL,
        [BackgroundStyle] nvarchar(max) NOT NULL,
        [FontFamily] nvarchar(max) NOT NULL,
        [WelcomeTitle] nvarchar(max) NULL,
        [WelcomeMessage] nvarchar(max) NULL,
        [CompletionTitle] nvarchar(max) NULL,
        [CompletionMessage] nvarchar(max) NULL,
        [ThankYouMessage] nvarchar(max) NULL,
        [StartAt] datetime2 NULL,
        [EndAt] datetime2 NULL,
        [TotalTimeLimitMinutes] int NULL,
        [PerQuestionTimeLimitSeconds] int NULL,
        [ShowCountdown] bit NOT NULL,
        [AllowBackwardNavigation] bit NOT NULL,
        [AllowReview] bit NOT NULL,
        [AllowUnanswered] bit NOT NULL,
        [AutoSubmitOnTimeout] bit NOT NULL,
        [AllowResume] bit NOT NULL,
        [MaxAttempts] int NULL,
        [AllowAnswerEditing] bit NOT NULL,
        [RandomizeQuestions] bit NOT NULL,
        [RandomizeOptions] bit NOT NULL,
        [OneQuestionPerPage] bit NOT NULL,
        [ShowProgress] bit NOT NULL,
        [ShowQuestionNumbers] bit NOT NULL,
        [ShowResultsImmediately] bit NOT NULL,
        [ShowCorrectAnswers] bit NOT NULL,
        [ShowExplanations] bit NOT NULL,
        [AllowAnonymous] bit NOT NULL,
        [AllowEditAfterSubmit] bit NOT NULL,
        [PassingPercentage] decimal(18,4) NULL,
        [AllowPartialScoring] bit NOT NULL,
        [NegativePerWrong] decimal(18,4) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormVersions_Forms_FormId] FOREIGN KEY ([FormId]) REFERENCES [Forms] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ImportDraftQuestions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ImportJobId] uniqueidentifier NOT NULL,
        [DocumentId] uniqueidentifier NULL,
        [SourceLocation] nvarchar(max) NOT NULL,
        [OriginalText] nvarchar(max) NOT NULL,
        [RawQuestionText] nvarchar(max) NULL,
        [CleanedText] nvarchar(max) NOT NULL,
        [Description] nvarchar(max) NULL,
        [SuggestedType] int NOT NULL,
        [FinalType] int NULL,
        [SuggestedDifficulty] int NOT NULL,
        [FinalDifficulty] int NULL,
        [PrimaryCategoryId] uniqueidentifier NULL,
        [SuggestedCategoryName] nvarchar(max) NULL,
        [SuggestedCategoryId] uniqueidentifier NULL,
        [SuggestedSubCategoryName] nvarchar(max) NULL,
        [SuggestedSubCategoryId] uniqueidentifier NULL,
        [SuggestedTagsJson] nvarchar(max) NULL,
        [TagsJson] nvarchar(max) NULL,
        [SecondaryCategoryIdsJson] nvarchar(max) NULL,
        [NumericAnswer] decimal(18,4) NULL,
        [NumericTolerance] decimal(18,4) NULL,
        [Confidence] decimal(18,4) NOT NULL,
        [NeedsReview] bit NOT NULL,
        [ReviewReason] nvarchar(max) NULL,
        [Status] int NOT NULL,
        [CategoryConfirmed] bit NOT NULL,
        [OptionsConfirmed] bit NOT NULL,
        [IsDuplicateCandidate] bit NOT NULL,
        [MergedIntoDraftId] uniqueidentifier NULL,
        [AdminEdited] bit NOT NULL,
        [Order] int NOT NULL,
        [ApprovedByUserId] uniqueidentifier NULL,
        [ApprovedAt] datetime2 NULL,
        [CreatedQuestionId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ImportDraftQuestions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ImportDraftQuestions_ImportJobs_ImportJobId] FOREIGN KEY ([ImportJobId]) REFERENCES [ImportJobs] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ImportedDocuments] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ImportJobId] uniqueidentifier NOT NULL,
        [FileUploadId] uniqueidentifier NOT NULL,
        [OriginalName] nvarchar(max) NOT NULL,
        [MimeType] nvarchar(max) NOT NULL,
        [SizeBytes] bigint NOT NULL,
        [Status] nvarchar(max) NOT NULL,
        [Error] nvarchar(max) NULL,
        [PageCount] int NULL,
        [ExtractedAt] datetime2 NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ImportedDocuments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ImportedDocuments_FileUploads_FileUploadId] FOREIGN KEY ([FileUploadId]) REFERENCES [FileUploads] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_ImportedDocuments_ImportJobs_ImportJobId] FOREIGN KEY ([ImportJobId]) REFERENCES [ImportJobs] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormSessions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [FormId] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [ParticipantId] uniqueidentifier NULL,
        [AnonymousId] nvarchar(80) NULL,
        [DepartmentId] uniqueidentifier NULL,
        [SessionToken] nvarchar(128) NOT NULL,
        [Status] int NOT NULL,
        [StartedAt] datetime2 NOT NULL,
        [LastActivityAt] datetime2 NOT NULL,
        [SubmittedAt] datetime2 NULL,
        [ExpiresAt] datetime2 NULL,
        [DurationSeconds] int NULL,
        [TotalQuestions] int NOT NULL,
        [AnsweredQuestions] int NOT NULL,
        [CompletionPercent] decimal(18,4) NOT NULL,
        [CurrentQuestionIndex] int NOT NULL,
        [AttemptNumber] int NOT NULL,
        [IpAddress] nvarchar(64) NULL,
        [Browser] nvarchar(120) NULL,
        [DeviceType] nvarchar(40) NULL,
        [TechnicalInfo] nvarchar(1000) NULL,
        [TotalScore] decimal(18,4) NULL,
        [MaxScore] decimal(18,4) NULL,
        [Percentage] decimal(18,4) NULL,
        [IsPassed] bit NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormSessions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormSessions_Participants_ParticipantId] FOREIGN KEY ([ParticipantId]) REFERENCES [Participants] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ParticipantFieldValues] (
        [Id] uniqueidentifier NOT NULL,
        [ParticipantId] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [FieldKey] nvarchar(80) NOT NULL,
        [Value] nvarchar(max) NULL,
        CONSTRAINT [PK_ParticipantFieldValues] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ParticipantFieldValues_Participants_ParticipantId] FOREIGN KEY ([ParticipantId]) REFERENCES [Participants] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [QuestionVersions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [QuestionId] uniqueidentifier NOT NULL,
        [VersionNumber] int NOT NULL,
        [Title] nvarchar(1000) NOT NULL,
        [Description] nvarchar(max) NULL,
        [Instructions] nvarchar(max) NULL,
        [ImageUrl] nvarchar(500) NULL,
        [AttachmentUrl] nvarchar(500) NULL,
        [Type] int NOT NULL,
        [Difficulty] int NOT NULL,
        [ExpectedSeconds] int NULL,
        [IsRequired] bit NOT NULL,
        [PrimaryCategoryId] uniqueidentifier NULL,
        [TagsText] nvarchar(max) NULL,
        [IsAiGenerated] bit NOT NULL,
        [IsApproved] bit NOT NULL,
        [NumericAnswer] decimal(18,4) NULL,
        [NumericTolerance] decimal(18,4) NULL,
        [AcceptedAnswersJson] nvarchar(max) NULL,
        [ScaleMin] int NULL,
        [ScaleMax] int NULL,
        [ScaleMinLabel] nvarchar(max) NULL,
        [ScaleMaxLabel] nvarchar(max) NULL,
        [RandomizeOptions] bit NOT NULL,
        [ValidationJson] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_QuestionVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_QuestionVersions_Categories_PrimaryCategoryId] FOREIGN KEY ([PrimaryCategoryId]) REFERENCES [Categories] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_QuestionVersions_Questions_QuestionId] FOREIGN KEY ([QuestionId]) REFERENCES [Questions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormParticipantFields] (
        [Id] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [FieldKey] nvarchar(80) NOT NULL,
        [Label] nvarchar(150) NOT NULL,
        [Mode] int NOT NULL,
        [IsCustom] bit NOT NULL,
        [Order] int NOT NULL,
        [IsRequiredForAnonymous] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormParticipantFields] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormParticipantFields_FormVersions_FormVersionId] FOREIGN KEY ([FormVersionId]) REFERENCES [FormVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormSections] (
        [Id] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Description] nvarchar(max) NULL,
        [Instructions] nvarchar(max) NULL,
        [Order] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormSections] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormSections_FormVersions_FormVersionId] FOREIGN KEY ([FormVersionId]) REFERENCES [FormVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [PerformanceLevels] (
        [Id] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [Name] nvarchar(100) NOT NULL,
        [MinPercentage] decimal(18,4) NOT NULL,
        [MaxPercentage] decimal(18,4) NOT NULL,
        [Color] nvarchar(max) NOT NULL,
        [Order] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_PerformanceLevels] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_PerformanceLevels_FormVersions_FormVersionId] FOREIGN KEY ([FormVersionId]) REFERENCES [FormVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ImportDraftOptions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [DraftQuestionId] uniqueidentifier NOT NULL,
        [Text] nvarchar(max) NOT NULL,
        [IsCorrect] bit NOT NULL,
        [Score] decimal(18,4) NOT NULL,
        [Order] int NOT NULL,
        [IsAiSuggested] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ImportDraftOptions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ImportDraftOptions_ImportDraftQuestions_DraftQuestionId] FOREIGN KEY ([DraftQuestionId]) REFERENCES [ImportDraftQuestions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [ExtractedContents] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [ImportJobId] uniqueidentifier NOT NULL,
        [DocumentId] uniqueidentifier NOT NULL,
        [Location] nvarchar(max) NOT NULL,
        [PageNumber] int NULL,
        [SheetName] nvarchar(max) NULL,
        [Order] int NOT NULL,
        [RawText] nvarchar(max) NOT NULL,
        [StructureJson] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_ExtractedContents] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ExtractedContents_ImportedDocuments_DocumentId] FOREIGN KEY ([DocumentId]) REFERENCES [ImportedDocuments] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [SessionAnswers] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormQuestionId] uniqueidentifier NOT NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [AnswerText] nvarchar(max) NULL,
        [NumericValue] decimal(18,4) NULL,
        [BoolValue] bit NULL,
        [DateValue] datetime2 NULL,
        [JsonValue] nvarchar(max) NULL,
        [IsAnswered] bit NOT NULL,
        [Score] decimal(18,4) NULL,
        [MaxScore] decimal(18,4) NULL,
        [IsCorrect] bit NULL,
        [CurrentVersionNumber] int NOT NULL,
        [FirstAnsweredAt] datetime2 NOT NULL,
        [LastAnsweredAt] datetime2 NOT NULL,
        [AnswerDurationSeconds] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_SessionAnswers] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SessionAnswers_FormSessions_SessionId] FOREIGN KEY ([SessionId]) REFERENCES [FormSessions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [SessionEvents] (
        [Id] bigint NOT NULL IDENTITY,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormQuestionId] uniqueidentifier NULL,
        [Type] nvarchar(60) NOT NULL,
        [DataJson] nvarchar(max) NULL,
        [OccurredAt] datetime2 NOT NULL,
        CONSTRAINT [PK_SessionEvents] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SessionEvents_FormSessions_SessionId] FOREIGN KEY ([SessionId]) REFERENCES [FormSessions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormQuestions] (
        [Id] uniqueidentifier NOT NULL,
        [FormVersionId] uniqueidentifier NOT NULL,
        [SectionId] uniqueidentifier NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [Order] int NOT NULL,
        [IsRequired] bit NOT NULL,
        [ScoreOverride] decimal(18,4) NULL,
        [PartialScoring] bit NULL,
        [NegativePerWrong] decimal(18,4) NULL,
        [TimeLimitSeconds] int NULL,
        [ShuffleOptions] bit NOT NULL,
        [TitleOverride] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormQuestions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormQuestions_FormVersions_FormVersionId] FOREIGN KEY ([FormVersionId]) REFERENCES [FormVersions] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_FormQuestions_QuestionVersions_QuestionVersionId] FOREIGN KEY ([QuestionVersionId]) REFERENCES [QuestionVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [MatrixRows] (
        [Id] uniqueidentifier NOT NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [Label] nvarchar(1000) NOT NULL,
        [Description] nvarchar(max) NULL,
        [Order] int NOT NULL,
        [CorrectOptionId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_MatrixRows] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_MatrixRows_QuestionVersions_QuestionVersionId] FOREIGN KEY ([QuestionVersionId]) REFERENCES [QuestionVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [QuestionCategories] (
        [Id] uniqueidentifier NOT NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [CategoryId] uniqueidentifier NOT NULL,
        [IsPrimary] bit NOT NULL,
        [Weight] decimal(18,4) NOT NULL,
        CONSTRAINT [PK_QuestionCategories] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_QuestionCategories_Categories_CategoryId] FOREIGN KEY ([CategoryId]) REFERENCES [Categories] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_QuestionCategories_QuestionVersions_QuestionVersionId] FOREIGN KEY ([QuestionVersionId]) REFERENCES [QuestionVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [QuestionOptions] (
        [Id] uniqueidentifier NOT NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [Text] nvarchar(1000) NOT NULL,
        [Description] nvarchar(max) NULL,
        [ImageUrl] nvarchar(max) NULL,
        [Order] int NOT NULL,
        [Score] decimal(18,4) NOT NULL,
        [IsCorrect] bit NOT NULL,
        [IsExclusive] bit NOT NULL,
        [Sentiment] int NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_QuestionOptions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_QuestionOptions_QuestionVersions_QuestionVersionId] FOREIGN KEY ([QuestionVersionId]) REFERENCES [QuestionVersions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [QuestionTags] (
        [Id] uniqueidentifier NOT NULL,
        [QuestionVersionId] uniqueidentifier NOT NULL,
        [TagId] uniqueidentifier NOT NULL,
        CONSTRAINT [PK_QuestionTags] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_QuestionTags_QuestionVersions_QuestionVersionId] FOREIGN KEY ([QuestionVersionId]) REFERENCES [QuestionVersions] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_QuestionTags_Tags_TagId] FOREIGN KEY ([TagId]) REFERENCES [Tags] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AnswerChoices] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionAnswerId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormQuestionId] uniqueidentifier NOT NULL,
        [QuestionOptionId] uniqueidentifier NOT NULL,
        CONSTRAINT [PK_AnswerChoices] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AnswerChoices_SessionAnswers_SessionAnswerId] FOREIGN KEY ([SessionAnswerId]) REFERENCES [SessionAnswers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [AnswerVersions] (
        [Id] uniqueidentifier NOT NULL,
        [CompanyId] uniqueidentifier NOT NULL,
        [SessionAnswerId] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [FormQuestionId] uniqueidentifier NOT NULL,
        [VersionNumber] int NOT NULL,
        [EventType] int NOT NULL,
        [AnswerText] nvarchar(max) NULL,
        [NumericValue] decimal(18,4) NULL,
        [BoolValue] bit NULL,
        [DateValue] datetime2 NULL,
        [JsonValue] nvarchar(max) NULL,
        [SelectedOptionIdsJson] nvarchar(max) NULL,
        [DisplayValue] nvarchar(2000) NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AnswerVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AnswerVersions_SessionAnswers_SessionAnswerId] FOREIGN KEY ([SessionAnswerId]) REFERENCES [SessionAnswers] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE TABLE [FormQuestionConditions] (
        [Id] uniqueidentifier NOT NULL,
        [FormQuestionId] uniqueidentifier NOT NULL,
        [DependsOnFormQuestionId] uniqueidentifier NOT NULL,
        [Operator] int NOT NULL,
        [Value] nvarchar(500) NULL,
        [HideWhenMatched] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NULL,
        CONSTRAINT [PK_FormQuestionConditions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_FormQuestionConditions_FormQuestions_FormQuestionId] FOREIGN KEY ([FormQuestionId]) REFERENCES [FormQuestions] ([Id]) ON DELETE NO ACTION
    );
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AiProcessingResults_ImportJobId] ON [AiProcessingResults] ([ImportJobId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_AiProviderConfigs_CompanyId] ON [AiProviderConfigs] ([CompanyId]) WHERE [CompanyId] IS NOT NULL');
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AnswerChoices_CompanyId_FormQuestionId] ON [AnswerChoices] ([CompanyId], [FormQuestionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AnswerChoices_CompanyId_QuestionOptionId] ON [AnswerChoices] ([CompanyId], [QuestionOptionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AnswerChoices_SessionAnswerId_QuestionOptionId] ON [AnswerChoices] ([SessionAnswerId], [QuestionOptionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AnswerVersions_CompanyId_SessionId] ON [AnswerVersions] ([CompanyId], [SessionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AnswerVersions_SessionAnswerId_VersionNumber] ON [AnswerVersions] ([SessionAnswerId], [VersionNumber]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AspNetRoleClaims_RoleId] ON [AspNetRoleClaims] ([RoleId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [RoleNameIndex] ON [AspNetRoles] ([NormalizedName]) WHERE [NormalizedName] IS NOT NULL');
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AspNetUserClaims_UserId] ON [AspNetUserClaims] ([UserId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AspNetUserLogins_UserId] ON [AspNetUserLogins] ([UserId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AspNetUserRoles_RoleId] ON [AspNetUserRoles] ([RoleId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [EmailIndex] ON [AspNetUsers] ([NormalizedEmail]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UserNameIndex] ON [AspNetUsers] ([NormalizedUserName]) WHERE [NormalizedUserName] IS NOT NULL');
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_CompanyId_CreatedAt] ON [AuditLogs] ([CompanyId], [CreatedAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_UserId_CreatedAt] ON [AuditLogs] ([UserId], [CreatedAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Categories_CompanyId_ParentId] ON [Categories] ([CompanyId], [ParentId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Categories_ParentId] ON [Categories] ([ParentId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Companies_Code] ON [Companies] ([Code]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_CompanyRoles_CompanyId_Key] ON [CompanyRoles] ([CompanyId], [Key]) WHERE [CompanyId] IS NOT NULL');
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_CompanySettings_CompanyId_Key] ON [CompanySettings] ([CompanyId], [Key]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Departments_CompanyId_Name] ON [Departments] ([CompanyId], [Name]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ExtractedContents_DocumentId] ON [ExtractedContents] ([DocumentId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ExtractedContents_ImportJobId] ON [ExtractedContents] ([ImportJobId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FileUploads_CompanyId_Purpose] ON [FileUploads] ([CompanyId], [Purpose]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_FormParticipantFields_FormVersionId_FieldKey] ON [FormParticipantFields] ([FormVersionId], [FieldKey]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormQuestionConditions_FormQuestionId] ON [FormQuestionConditions] ([FormQuestionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormQuestions_FormVersionId_Order] ON [FormQuestions] ([FormVersionId], [Order]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormQuestions_QuestionVersionId] ON [FormQuestions] ([QuestionVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Forms_CompanyId_Status] ON [Forms] ([CompanyId], [Status]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Forms_CompanyId_Type] ON [Forms] ([CompanyId], [Type]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Forms_PublicToken] ON [Forms] ([PublicToken]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSections_FormVersionId] ON [FormSections] ([FormVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_CompanyId_DepartmentId] ON [FormSessions] ([CompanyId], [DepartmentId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_CompanyId_FormId_Status] ON [FormSessions] ([CompanyId], [FormId], [Status]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_CompanyId_StartedAt] ON [FormSessions] ([CompanyId], [StartedAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_CompanyId_Status_LastActivityAt] ON [FormSessions] ([CompanyId], [Status], [LastActivityAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_FormId_ParticipantId] ON [FormSessions] ([FormId], [ParticipantId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_FormSessions_ParticipantId] ON [FormSessions] ([ParticipantId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_FormSessions_SessionToken] ON [FormSessions] ([SessionToken]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_FormVersions_FormId_VersionNumber] ON [FormVersions] ([FormId], [VersionNumber]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportApprovals_ImportJobId] ON [ImportApprovals] ([ImportJobId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportDraftOptions_DraftQuestionId] ON [ImportDraftOptions] ([DraftQuestionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportDraftQuestions_ImportJobId_Order] ON [ImportDraftQuestions] ([ImportJobId], [Order]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportedDocuments_FileUploadId] ON [ImportedDocuments] ([FileUploadId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportedDocuments_ImportJobId] ON [ImportedDocuments] ([ImportJobId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ImportJobs_CompanyId_Status] ON [ImportJobs] ([CompanyId], [Status]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_MatrixRows_QuestionVersionId] ON [MatrixRows] ([QuestionVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_ParticipantFieldValues_ParticipantId_FieldKey] ON [ParticipantFieldValues] ([ParticipantId], [FieldKey]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Participants_CompanyId_DepartmentId] ON [Participants] ([CompanyId], [DepartmentId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Participants_CompanyId_Email] ON [Participants] ([CompanyId], [Email]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Participants_CompanyId_Phone] ON [Participants] ([CompanyId], [Phone]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_PerformanceLevels_FormVersionId] ON [PerformanceLevels] ([FormVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionCategories_CategoryId] ON [QuestionCategories] ([CategoryId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_QuestionCategories_QuestionVersionId_CategoryId] ON [QuestionCategories] ([QuestionVersionId], [CategoryId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionOptions_QuestionVersionId_Order] ON [QuestionOptions] ([QuestionVersionId], [Order]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Questions_CompanyId_IsArchived] ON [Questions] ([CompanyId], [IsArchived]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_QuestionTags_QuestionVersionId_TagId] ON [QuestionTags] ([QuestionVersionId], [TagId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionTags_TagId] ON [QuestionTags] ([TagId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionVersions_CompanyId_PrimaryCategoryId] ON [QuestionVersions] ([CompanyId], [PrimaryCategoryId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionVersions_CompanyId_Type] ON [QuestionVersions] ([CompanyId], [Type]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuestionVersions_PrimaryCategoryId] ON [QuestionVersions] ([PrimaryCategoryId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_QuestionVersions_QuestionId_VersionNumber] ON [QuestionVersions] ([QuestionId], [VersionNumber]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_QuizResults_CompanyId_FormVersionId] ON [QuizResults] ([CompanyId], [FormVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_QuizResults_SessionId] ON [QuizResults] ([SessionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_RefreshTokens_TokenHash] ON [RefreshTokens] ([TokenHash]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_RefreshTokens_UserId] ON [RefreshTokens] ([UserId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_RolePermissions_RoleId_Permission] ON [RolePermissions] ([RoleId], [Permission]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SessionAnswers_CompanyId_FormQuestionId] ON [SessionAnswers] ([CompanyId], [FormQuestionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SessionAnswers_SessionId_FormQuestionId] ON [SessionAnswers] ([SessionId], [FormQuestionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SessionEvents_CompanyId_OccurredAt] ON [SessionEvents] ([CompanyId], [OccurredAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SessionEvents_CompanyId_SessionId_OccurredAt] ON [SessionEvents] ([CompanyId], [SessionId], [OccurredAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SessionEvents_CompanyId_Type_OccurredAt] ON [SessionEvents] ([CompanyId], [Type], [OccurredAt]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SessionEvents_SessionId] ON [SessionEvents] ([SessionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_SurveyResults_CompanyId_FormVersionId] ON [SurveyResults] ([CompanyId], [FormVersionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SurveyResults_SessionId] ON [SurveyResults] ([SessionId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Tags_CompanyId_Name] ON [Tags] ([CompanyId], [Name]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_UserCompanyAssignments_CompanyId] ON [UserCompanyAssignments] ([CompanyId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_UserCompanyAssignments_RoleId] ON [UserCompanyAssignments] ([RoleId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_UserCompanyAssignments_UserId_CompanyId] ON [UserCompanyAssignments] ([UserId], [CompanyId]);
END;
GO

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215132638_InitialCreate'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261215132638_InitialCreate', N'8.0.11');
END;
GO

COMMIT;
GO

