namespace UniAsk.Application.Abstractions;

/// <summary>Per-request tenant and caller context, resolved from the authenticated principal and X-Company-Id header.</summary>
public interface ITenantContext
{
    Guid? CompanyId { get; set; }
    Guid? UserId { get; set; }
    string? UserName { get; set; }
    bool IsSuperAdmin { get; set; }
    /// <summary>Set for dedicated form viewer accounts; limits all data access to this form.</summary>
    Guid? RestrictedFormId { get; set; }
    string? IpAddress { get; set; }
}
