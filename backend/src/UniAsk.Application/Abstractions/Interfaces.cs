using UniAsk.Domain.Entities;

namespace UniAsk.Application.Abstractions;

public interface IPermissionService
{
    /// <summary>Permissions of the current caller inside the current company (super admin gets all).</summary>
    Task<HashSet<string>> GetPermissionsAsync();
    Task<bool> HasAsync(string permission);
    Task<bool> HasCompanyAccessAsync(Guid userId, Guid companyId);
}

public interface IAuditService
{
    Task LogAsync(string action, string? entityType = null, string? entityId = null, string? summary = null, object? details = null, Guid? companyId = null);
}

public interface IJwtTokenService
{
    (string token, DateTime expiresAt) CreateAccessToken(AppUser user, bool isSuperAdmin);
    string CreateRefreshToken();
    string HashToken(string token);
}

public interface IFileStorage
{
    Task<FileUpload> SaveAsync(Guid companyId, Stream content, string originalName, string? contentType, string purpose, bool isPublic, Guid? userId, CancellationToken ct = default);
    string? ResolvePath(FileUpload file);
}

public interface IRealtimeNotifier
{
    Task NotifySessionActivityAsync(Guid companyId, object payload);
    Task NotifyLiveStatsChangedAsync(Guid companyId);
    Task NotifyImportProgressAsync(Guid companyId, Guid jobId, string status, string? message = null);
}

public interface IBackgroundQueue
{
    ValueTask EnqueueImportAsync(Guid companyId, Guid importJobId);
    ValueTask EnqueueAnalyticsRefreshAsync(Guid companyId);
}

public record DocumentSection(string Location, int? PageNumber, string? SheetName, int Order, string RawText, string? StructureJson);

public interface IDocumentExtractionService
{
    /// <summary>Validate real content (magic bytes/MIME) and extract text units. Throws InvalidOperationException for unsupported content.</summary>
    Task<(string MimeType, int? PageCount, List<DocumentSection> Sections)> ExtractAsync(string filePath, string fileName, string? declaredContentType, CancellationToken ct = default);
}

public record AiRequest(string System, string User, string TaskName);

public record AiResponse(bool Success, string? Json, string Provider, string Model, int? TokensIn = null, int? TokensOut = null, string? Error = null);

public record AiOptions(string Provider, string? BaseUrl, string? ApiKey, string? Model, decimal Temperature, int MaxTokens, int TimeoutSeconds, int MaxRetries);

public interface IAiProvider
{
    string Name { get; }
    Task<AiResponse> CompleteAsync(AiRequest request, AiOptions options, CancellationToken ct = default);
}

public interface IAiProviderResolver
{
    Task<AiOptions> ResolveAsync(Guid companyId, CancellationToken ct = default);
    string? ProtectKey(string apiKey);
    string? UnprotectKey(string? protectedKey);
}
