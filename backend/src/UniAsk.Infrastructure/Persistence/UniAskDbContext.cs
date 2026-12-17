using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using UniAsk.Application.Abstractions;
using UniAsk.Domain;
using UniAsk.Domain.Entities;

namespace UniAsk.Infrastructure.Persistence;

public class UniAskDbContext : IdentityDbContext<AppUser, AppRole, Guid>
{
    private readonly ITenantContext _tenant;

    public UniAskDbContext(DbContextOptions<UniAskDbContext> options, ITenantContext tenant) : base(options)
    {
        _tenant = tenant;
    }

    /// <summary>Current tenant id. Guid.Empty means no company context: tenant-scoped queries return nothing.</summary>
    public Guid TenantId => _tenant.CompanyId ?? Guid.Empty;

    public DbSet<Company> Companies => Set<Company>();
    public DbSet<CompanySetting> CompanySettings => Set<CompanySetting>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<CompanyRole> CompanyRoles => Set<CompanyRole>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<UserCompanyAssignment> UserCompanyAssignments => Set<UserCompanyAssignment>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Tag> Tags => Set<Tag>();
    public DbSet<Question> Questions => Set<Question>();
    public DbSet<QuestionVersion> QuestionVersions => Set<QuestionVersion>();
    public DbSet<QuestionOption> QuestionOptions => Set<QuestionOption>();
    public DbSet<MatrixRow> MatrixRows => Set<MatrixRow>();
    public DbSet<QuestionCategory> QuestionCategories => Set<QuestionCategory>();
    public DbSet<QuestionTag> QuestionTags => Set<QuestionTag>();
    public DbSet<Form> Forms => Set<Form>();
    public DbSet<FormVersion> FormVersions => Set<FormVersion>();
    public DbSet<FormSection> FormSections => Set<FormSection>();
    public DbSet<FormQuestion> FormQuestions => Set<FormQuestion>();
    public DbSet<FormQuestionCondition> FormQuestionConditions => Set<FormQuestionCondition>();
    public DbSet<FormParticipantField> FormParticipantFields => Set<FormParticipantField>();
    public DbSet<PerformanceLevel> PerformanceLevels => Set<PerformanceLevel>();
    public DbSet<Participant> Participants => Set<Participant>();
    public DbSet<ParticipantFieldValue> ParticipantFieldValues => Set<ParticipantFieldValue>();
    public DbSet<FormSession> FormSessions => Set<FormSession>();
    public DbSet<SessionAnswer> SessionAnswers => Set<SessionAnswer>();
    public DbSet<AnswerVersion> AnswerVersions => Set<AnswerVersion>();
    public DbSet<AnswerChoice> AnswerChoices => Set<AnswerChoice>();
    public DbSet<SessionEvent> SessionEvents => Set<SessionEvent>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<QuizResult> QuizResults => Set<QuizResult>();
    public DbSet<SurveyResult> SurveyResults => Set<SurveyResult>();
    public DbSet<FileUpload> FileUploads => Set<FileUpload>();
    public DbSet<ImportJob> ImportJobs => Set<ImportJob>();
    public DbSet<ImportedDocument> ImportedDocuments => Set<ImportedDocument>();
    public DbSet<ExtractedContent> ExtractedContents => Set<ExtractedContent>();
    public DbSet<AiProcessingResult> AiProcessingResults => Set<AiProcessingResult>();
    public DbSet<ImportDraftQuestion> ImportDraftQuestions => Set<ImportDraftQuestion>();
    public DbSet<ImportDraftOption> ImportDraftOptions => Set<ImportDraftOption>();
    public DbSet<ImportApproval> ImportApprovals => Set<ImportApproval>();
    public DbSet<AiProviderConfig> AiProviderConfigs => Set<AiProviderConfig>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // SQLite does not support DateTimeOffset ordering well; we store UTC DateTime everywhere.
        configurationBuilder.Properties<decimal>().HavePrecision(18, 4);
        configurationBuilder.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
    }

    private sealed class UtcDateTimeConverter : ValueConverter<DateTime, DateTime>
    {
        public UtcDateTimeConverter() : base(
            v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc))
        { }
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);

        b.Entity<AppUser>(e =>
        {
            e.Property(x => x.FullName).HasMaxLength(200).IsRequired();
            e.HasMany(x => x.Assignments).WithOne(x => x.User).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AppRole>().Property(x => x.Description).HasMaxLength(500);

        b.Entity<Company>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Code).HasMaxLength(50).IsRequired();
            e.Property(x => x.PrimaryColor).HasMaxLength(20);
            e.Property(x => x.SecondaryColor).HasMaxLength(20);
            e.HasIndex(x => x.Code).IsUnique();
            e.HasQueryFilter(x => !x.IsDeleted);
        });
        b.Entity<CompanySetting>(e =>
        {
            e.Property(x => x.Key).HasMaxLength(100).IsRequired();
            e.Property(x => x.Value).HasMaxLength(4000);
            e.HasIndex(x => new { x.CompanyId, x.Key }).IsUnique();
        });

        b.Entity<RefreshToken>(e =>
        {
            e.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            e.HasIndex(x => x.TokenHash).IsUnique();
            e.HasIndex(x => x.UserId);
        });

        b.Entity<CompanyRole>(e =>
        {
            e.Property(x => x.Key).HasMaxLength(60).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.HasIndex(x => new { x.CompanyId, x.Key }).IsUnique();
            e.HasMany(x => x.Permissions).WithOne().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<RolePermission>(e =>
        {
            e.Property(x => x.Permission).HasMaxLength(80).IsRequired();
            e.HasIndex(x => new { x.RoleId, x.Permission }).IsUnique();
        });
        b.Entity<UserCompanyAssignment>(e =>
        {
            e.HasIndex(x => new { x.UserId, x.CompanyId }).IsUnique();
            e.HasIndex(x => x.CompanyId);
            e.HasOne(x => x.Role).WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Department>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Code).HasMaxLength(40);
            e.HasIndex(x => new { x.CompanyId, x.Name });
            e.HasQueryFilter(x => !x.IsDeleted && x.CompanyId == TenantId);
        });

        b.Entity<Category>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Color).HasMaxLength(20);
            e.Property(x => x.Icon).HasMaxLength(60);
            e.HasOne(x => x.Parent).WithMany(x => x.Children).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.CompanyId, x.ParentId });
            e.HasQueryFilter(x => !x.IsDeleted && x.CompanyId == TenantId);
        });

        b.Entity<Tag>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(80).IsRequired();
            e.Property(x => x.Color).HasMaxLength(20);
            e.HasIndex(x => new { x.CompanyId, x.Name }).IsUnique();
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });

        b.Entity<Question>(e =>
        {
            e.HasIndex(x => new { x.CompanyId, x.IsArchived });
            e.HasQueryFilter(x => !x.IsDeleted && x.CompanyId == TenantId);
            e.HasMany(x => x.Versions).WithOne(x => x.Question).HasForeignKey(x => x.QuestionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<QuestionVersion>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(1000).IsRequired();
            e.Property(x => x.ImageUrl).HasMaxLength(500);
            e.Property(x => x.AttachmentUrl).HasMaxLength(500);
            e.HasIndex(x => new { x.QuestionId, x.VersionNumber }).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.PrimaryCategoryId });
            e.HasIndex(x => new { x.CompanyId, x.Type });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasOne(x => x.PrimaryCategory).WithMany().HasForeignKey(x => x.PrimaryCategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.MatrixRows).WithOne().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Categories).WithOne().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.QuestionTags).WithOne().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<QuestionOption>(e => { e.Property(x => x.Text).HasMaxLength(1000).IsRequired(); e.HasIndex(x => new { x.QuestionVersionId, x.Order }); });
        b.Entity<MatrixRow>(e => { e.Property(x => x.Label).HasMaxLength(1000).IsRequired(); e.HasIndex(x => x.QuestionVersionId); });
        b.Entity<QuestionCategory>(e =>
        {
            e.HasIndex(x => new { x.QuestionVersionId, x.CategoryId }).IsUnique();
            e.HasIndex(x => x.CategoryId);
            e.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<QuestionTag>(e =>
        {
            e.HasIndex(x => new { x.QuestionVersionId, x.TagId }).IsUnique();
            e.HasOne(x => x.Tag).WithMany().HasForeignKey(x => x.TagId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Form>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.Property(x => x.PublicToken).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.PublicToken).IsUnique();
            e.Property(x => x.StatsToken).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.StatsToken);
            e.Property(x => x.ViewerUsername).HasMaxLength(80);
            e.Property(x => x.ViewerPassword).HasMaxLength(80);
            e.HasIndex(x => new { x.CompanyId, x.Status });
            e.HasIndex(x => new { x.CompanyId, x.Type });
            e.HasQueryFilter(x => !x.IsDeleted && x.CompanyId == TenantId);
            e.HasMany(x => x.Versions).WithOne(x => x.Form).HasForeignKey(x => x.FormId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<FormVersion>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.HasIndex(x => new { x.FormId, x.VersionNumber }).IsUnique();
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasMany(x => x.Sections).WithOne().HasForeignKey(x => x.FormVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Questions).WithOne().HasForeignKey(x => x.FormVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.ParticipantFields).WithOne().HasForeignKey(x => x.FormVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.PerformanceLevels).WithOne().HasForeignKey(x => x.FormVersionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<FormSection>(e => { e.Property(x => x.Title).HasMaxLength(300).IsRequired(); });
        b.Entity<FormQuestion>(e =>
        {
            e.HasIndex(x => new { x.FormVersionId, x.Order });
            e.HasIndex(x => x.QuestionVersionId);
            e.HasOne(x => x.QuestionVersion).WithMany().HasForeignKey(x => x.QuestionVersionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Conditions).WithOne().HasForeignKey(x => x.FormQuestionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<FormQuestionCondition>(e => { e.Property(x => x.Value).HasMaxLength(500); });
        b.Entity<FormParticipantField>(e =>
        {
            e.Property(x => x.FieldKey).HasMaxLength(80).IsRequired();
            e.Property(x => x.Label).HasMaxLength(150).IsRequired();
            e.HasIndex(x => new { x.FormVersionId, x.FieldKey }).IsUnique();
        });
        b.Entity<PerformanceLevel>(e => { e.Property(x => x.Name).HasMaxLength(100).IsRequired(); });

        b.Entity<Participant>(e =>
        {
            e.Property(x => x.FullName).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(40);
            e.Property(x => x.Email).HasMaxLength(200);
            e.Property(x => x.EmployeeId).HasMaxLength(60);
            e.HasIndex(x => new { x.CompanyId, x.Phone });
            e.HasIndex(x => new { x.CompanyId, x.Email });
            e.HasIndex(x => new { x.CompanyId, x.DepartmentId });
            e.HasQueryFilter(x => !x.IsDeleted && x.CompanyId == TenantId);
            e.HasMany(x => x.FieldValues).WithOne().HasForeignKey(x => x.ParticipantId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ParticipantFieldValue>(e => { e.Property(x => x.FieldKey).HasMaxLength(80).IsRequired(); e.HasIndex(x => new { x.ParticipantId, x.FieldKey }); });

        b.Entity<FormSession>(e =>
        {
            e.Property(x => x.SessionToken).HasMaxLength(128).IsRequired();
            e.Property(x => x.AnonymousId).HasMaxLength(80);
            e.Property(x => x.IpAddress).HasMaxLength(64);
            e.Property(x => x.Browser).HasMaxLength(120);
            e.Property(x => x.DeviceType).HasMaxLength(40);
            e.Property(x => x.TechnicalInfo).HasMaxLength(1000);
            e.HasIndex(x => x.SessionToken).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.FormId, x.Status });
            e.HasIndex(x => new { x.CompanyId, x.Status, x.LastActivityAt });
            e.HasIndex(x => new { x.CompanyId, x.DepartmentId });
            e.HasIndex(x => new { x.FormId, x.ParticipantId });
            e.HasIndex(x => new { x.CompanyId, x.StartedAt });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasOne(x => x.Participant).WithMany().HasForeignKey(x => x.ParticipantId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Answers).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Events).WithOne().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<SessionAnswer>(e =>
        {
            e.HasIndex(x => new { x.SessionId, x.FormQuestionId }).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.FormQuestionId });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasMany(x => x.Versions).WithOne().HasForeignKey(x => x.SessionAnswerId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Choices).WithOne().HasForeignKey(x => x.SessionAnswerId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<AnswerVersion>(e =>
        {
            e.Property(x => x.DisplayValue).HasMaxLength(2000);
            e.HasIndex(x => new { x.SessionAnswerId, x.VersionNumber });
            e.HasIndex(x => new { x.CompanyId, x.SessionId });
        });
        b.Entity<AnswerChoice>(e =>
        {
            e.HasIndex(x => new { x.SessionAnswerId, x.QuestionOptionId }).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.QuestionOptionId });
            e.HasIndex(x => new { x.CompanyId, x.FormQuestionId });
        });
        b.Entity<SessionEvent>(e =>
        {
            e.Property(x => x.Type).HasMaxLength(60).IsRequired();
            e.HasIndex(x => new { x.CompanyId, x.SessionId, x.OccurredAt });
            e.HasIndex(x => new { x.CompanyId, x.Type, x.OccurredAt });
            e.HasIndex(x => new { x.CompanyId, x.OccurredAt });
            // No query filter: high-volume append-only log, always queried with explicit tenant predicates.
        });
        b.Entity<AuditLog>(e =>
        {
            e.Property(x => x.Action).HasMaxLength(120).IsRequired();
            e.Property(x => x.UserName).HasMaxLength(200);
            e.HasIndex(x => new { x.CompanyId, x.CreatedAt });
            e.HasIndex(x => new { x.UserId, x.CreatedAt });
        });

        b.Entity<QuizResult>(e =>
        {
            e.HasIndex(x => x.SessionId).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.FormVersionId });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<SurveyResult>(e =>
        {
            e.HasIndex(x => x.SessionId).IsUnique();
            e.HasIndex(x => new { x.CompanyId, x.FormVersionId });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });

        b.Entity<FileUpload>(e =>
        {
            e.Property(x => x.OriginalName).HasMaxLength(300).IsRequired();
            e.Property(x => x.StoredPath).HasMaxLength(500).IsRequired();
            e.Property(x => x.Sha256).HasMaxLength(64);
            e.Property(x => x.Extension).HasMaxLength(20);
            e.HasIndex(x => new { x.CompanyId, x.Purpose });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<ImportJob>(e =>
        {
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.HasIndex(x => new { x.CompanyId, x.Status });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasMany(x => x.Documents).WithOne().HasForeignKey(x => x.ImportJobId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.DraftQuestions).WithOne().HasForeignKey(x => x.ImportJobId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ImportedDocument>(e =>
        {
            e.HasOne(x => x.FileUpload).WithMany().HasForeignKey(x => x.FileUploadId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Contents).WithOne().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict);
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<ExtractedContent>(e =>
        {
            e.HasIndex(x => x.DocumentId);
            e.HasIndex(x => x.ImportJobId);
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<AiProcessingResult>(e =>
        {
            e.HasIndex(x => x.ImportJobId);
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<ImportDraftQuestion>(e =>
        {
            e.HasIndex(x => new { x.ImportJobId, x.Order });
            e.HasQueryFilter(x => x.CompanyId == TenantId);
            e.HasMany(x => x.Options).WithOne().HasForeignKey(x => x.DraftQuestionId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ImportDraftOption>(e => e.HasQueryFilter(x => x.CompanyId == TenantId));
        b.Entity<ImportApproval>(e =>
        {
            e.HasIndex(x => x.ImportJobId);
            e.HasQueryFilter(x => x.CompanyId == TenantId);
        });
        b.Entity<AiProviderConfig>(e =>
        {
            e.Property(x => x.Provider).HasMaxLength(60).IsRequired();
            e.HasIndex(x => x.CompanyId).IsUnique();
        });

        // Restrict deletes everywhere to avoid accidental cascades on historical data.
        foreach (var fk in b.Model.GetEntityTypes().SelectMany(t => t.GetForeignKeys()))
            fk.DeleteBehavior = DeleteBehavior.Restrict;
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        PrepareEntities();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        PrepareEntities();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private void PrepareEntities()
    {
        var now = DateTime.UtcNow;
        foreach (var entry in ChangeTracker.Entries())
        {
            var type = entry.Entity.GetType();

            // Append-only tables: never allow overwrite or delete.
            if ((entry.Entity is SessionEvent || entry.Entity is AnswerVersion || entry.Entity is AuditLog) &&
                entry.State is EntityState.Modified or EntityState.Deleted)
                throw new InvalidOperationException($"{type.Name} is append-only and cannot be modified or deleted.");

            if (entry.Entity is ITenantEntity tenantEntity)
            {
                if (entry.State == EntityState.Added)
                {
                    if (TenantId == Guid.Empty)
                    {
                        if (tenantEntity.CompanyId == Guid.Empty)
                            throw new InvalidOperationException($"{type.Name} requires a CompanyId.");
                    }
                    else
                    {
                        if (tenantEntity.CompanyId == Guid.Empty) tenantEntity.CompanyId = TenantId;
                        else if (tenantEntity.CompanyId != TenantId)
                            throw new UnauthorizedAccessException($"Cross-tenant write blocked for {type.Name}.");
                    }
                }
                else if (TenantId != Guid.Empty && tenantEntity.CompanyId != TenantId && entry.State is EntityState.Modified or EntityState.Deleted)
                {
                    throw new UnauthorizedAccessException($"Cross-tenant modification blocked for {type.Name}.");
                }
            }

            if (entry.Entity is BaseEntity be)
            {
                if (entry.State == EntityState.Added && be.CreatedAt == default) be.CreatedAt = now;
                if (entry.State == EntityState.Modified) be.UpdatedAt = now;
            }
        }
    }
}
