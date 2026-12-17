using UniAsk.Application.Abstractions;

namespace UniAsk.Infrastructure.Tenancy;

public class TenantContext : ITenantContext
{
    public Guid? CompanyId { get; set; }
    public Guid? UserId { get; set; }
    public string? UserName { get; set; }
    public bool IsSuperAdmin { get; set; }
    public Guid? RestrictedFormId { get; set; }
    public string? IpAddress { get; set; }
}
