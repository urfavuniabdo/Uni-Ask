using System.Text.Json;
using UniAsk.Application.Abstractions;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class AuditService : IAuditService
{
    private readonly UniAskDbContext _db;
    private readonly ITenantContext _tenant;

    public AuditService(UniAskDbContext db, ITenantContext tenant)
    {
        _db = db;
        _tenant = tenant;
    }

    public async Task LogAsync(string action, string? entityType = null, string? entityId = null, string? summary = null, object? details = null, Guid? companyId = null)
    {
        _db.AuditLogs.Add(new AuditLog
        {
            CompanyId = companyId ?? _tenant.CompanyId,
            UserId = _tenant.UserId,
            UserName = _tenant.UserName,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Summary = summary,
            DetailsJson = details == null ? null : JsonSerializer.Serialize(details),
            IpAddress = _tenant.IpAddress,
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync();
    }
}
