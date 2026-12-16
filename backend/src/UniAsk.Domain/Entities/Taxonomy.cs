namespace UniAsk.Domain.Entities;

/// <summary>Hierarchical category. Supports unlimited nesting through ParentId (self reference, same company).</summary>
public class Category : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public Guid? ParentId { get; set; }
    public Category? Parent { get; set; }
    public List<Category> Children { get; set; } = new();
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Color { get; set; } = "#0e6b5c";
    public string? Icon { get; set; }
    /// <summary>Analytical importance multiplier (1.0 = normal).</summary>
    public decimal Weight { get; set; } = 1m;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDeleted { get; set; }
    /// <summary>Dynamic classification attributes (custom field definitions) — genuinely flexible metadata.</summary>
    public string? CustomFieldsJson { get; set; }
}

public class Tag : BaseEntity, ITenantEntity
{
    public Guid CompanyId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Color { get; set; } = "#64748b";
}
