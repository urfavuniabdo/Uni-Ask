using Microsoft.AspNetCore.Identity;

namespace UniAsk.Domain.Entities;

public abstract class BaseEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}

public interface ITenantEntity
{
    Guid CompanyId { get; set; }
}

public class Company : BaseEntity
{
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? LogoUrl { get; set; }
    public string PrimaryColor { get; set; } = "#2563eb";
    public string SecondaryColor { get; set; } = "#f97316";
    public string? ContactName { get; set; }
    public string? ContactEmail { get; set; }
    public string? ContactPhone { get; set; }
    public CompanyStatus Status { get; set; } = CompanyStatus.Active;
    public bool IsDeleted { get; set; }
    public DateTime? ArchivedAt { get; set; }
    public List<CompanySetting> Settings { get; set; } = new();
}

public class CompanySetting
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CompanyId { get; set; }
    public string Key { get; set; } = string.Empty;
    public string? Value { get; set; }
}

public class AppUser : IdentityUser<Guid>
{
    public string FullName { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? LastLoginAt { get; set; }
    /// <summary>When set, the user can only see stats/responses of this single form.</summary>
    public Guid? RestrictedFormId { get; set; }
    public List<UserCompanyAssignment> Assignments { get; set; } = new();
}

public class AppRole : IdentityRole<Guid>
{
    public string? Description { get; set; }
}

public class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByTokenHash { get; set; }
}

/// <summary>Company role. System roles have CompanyId = null and act as shared templates.</summary>
public class CompanyRole : BaseEntity
{
    public Guid? CompanyId { get; set; }
    public string Key { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public bool IsSystem { get; set; }
    public List<RolePermission> Permissions { get; set; } = new();
}

public class RolePermission
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RoleId { get; set; }
    public string Permission { get; set; } = string.Empty;
}

/// <summary>Links a user to a company with one role. A user can have different roles in different companies.</summary>
public class UserCompanyAssignment : BaseEntity
{
    public Guid UserId { get; set; }
    public Guid CompanyId { get; set; }
    public Guid RoleId { get; set; }
    public CompanyRole? Role { get; set; }
    public bool IsActive { get; set; } = true;
    public Guid? AssignedByUserId { get; set; }
    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;
    public AppUser? User { get; set; }
}

public class Department : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Code { get; set; }
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; }
}
