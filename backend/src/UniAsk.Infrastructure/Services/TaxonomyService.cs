using Microsoft.EntityFrameworkCore;
using UniAsk.Application.Abstractions;
using UniAsk.Application.Dtos;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Services;

public class TaxonomyService
{
    private readonly UniAskDbContext _db;
    private readonly IAuditService _audit;

    public TaxonomyService(UniAskDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    // ───────────── Departments ─────────────
    public async Task<DepartmentDto[]> ListDepartmentsAsync()
    {
        var deps = await _db.Departments.AsNoTracking().OrderBy(d => d.Name).ToListAsync();
        var counts = await _db.Participants.AsNoTracking().Where(p => p.DepartmentId != null)
            .GroupBy(p => p.DepartmentId!.Value).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        return deps.Select(d => new DepartmentDto(d.Id, d.Name, d.Code, d.Description, d.IsActive, counts.GetValueOrDefault(d.Id))).ToArray();
    }

    public async Task<DepartmentDto> CreateDepartmentAsync(DepartmentUpsertRequest req)
    {
        var name = (req.Name ?? "").Trim();
        if (name.Length < 2) throw AppException.BadRequest("اسم القسم مطلوب");
        if (await _db.Departments.AnyAsync(d => d.Name == name)) throw AppException.Conflict("يوجد قسم بنفس الاسم");
        var dep = new Department { Name = name, Code = req.Code, Description = req.Description, IsActive = req.IsActive };
        _db.Departments.Add(dep);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Department.Created", "Department", dep.Id.ToString(), $"إنشاء قسم {dep.Name}", req);
        return new DepartmentDto(dep.Id, dep.Name, dep.Code, dep.Description, dep.IsActive, 0);
    }

    public async Task<DepartmentDto> UpdateDepartmentAsync(Guid id, DepartmentUpsertRequest req)
    {
        var dep = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id) ?? throw AppException.NotFound("القسم غير موجود");
        var name = (req.Name ?? "").Trim();
        if (await _db.Departments.AnyAsync(d => d.Name == name && d.Id != id)) throw AppException.Conflict("يوجد قسم بنفس الاسم");
        dep.Name = name;
        dep.Code = req.Code;
        dep.Description = req.Description;
        dep.IsActive = req.IsActive;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Department.Updated", "Department", dep.Id.ToString(), $"تعديل قسم {dep.Name}", req);
        return new DepartmentDto(dep.Id, dep.Name, dep.Code, dep.Description, dep.IsActive, 0);
    }

    public async Task DeleteDepartmentAsync(Guid id)
    {
        var dep = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id) ?? throw AppException.NotFound("القسم غير موجود");
        var inUse = await _db.Participants.AnyAsync(p => p.DepartmentId == id) || await _db.FormSessions.AnyAsync(s => s.DepartmentId == id);
        if (inUse) { dep.IsActive = false; dep.IsDeleted = true; }
        else _db.Departments.Remove(dep);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Department.Deleted", "Department", id.ToString(), $"حذف قسم {dep.Name}");
    }

    // ───────────── Categories ─────────────
    public async Task<CategoryDto[]> ListCategoriesAsync()
    {
        var cats = await _db.Categories.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Name).ToListAsync();
        var usage = await _db.QuestionCategories.AsNoTracking().Where(qc => qc.Category != null && !qc.Category.IsDeleted)
            .GroupBy(qc => qc.CategoryId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count);
        return cats.Select(c => new CategoryDto(c.Id, c.ParentId, c.Name, c.Description, c.Color, c.Icon, c.Weight, c.SortOrder, c.IsActive,
            c.CustomFieldsJson, usage.GetValueOrDefault(c.Id), cats.Count(x => x.ParentId == c.Id))).ToArray();
    }

    public async Task<CategoryDto> CreateCategoryAsync(CategoryUpsertRequest req)
    {
        var name = (req.Name ?? "").Trim();
        if (name.Length < 2) throw AppException.BadRequest("اسم التصنيف مطلوب");
        if (req.ParentId != null && !await _db.Categories.AnyAsync(c => c.Id == req.ParentId))
            throw AppException.BadRequest("التصنيف الأب غير موجود");
        var cat = new Category
        {
            Name = name, Description = req.Description, ParentId = req.ParentId,
            Color = string.IsNullOrWhiteSpace(req.Color) ? "#0e6b5c" : req.Color, Icon = req.Icon,
            Weight = req.Weight <= 0 ? 1 : req.Weight, SortOrder = req.SortOrder, IsActive = req.IsActive, CustomFieldsJson = req.CustomFieldsJson
        };
        _db.Categories.Add(cat);
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Category.Created", "Category", cat.Id.ToString(), $"إنشاء تصنيف {cat.Name}", req);
        return (await ListCategoriesAsync()).First(c => c.Id == cat.Id);
    }

    public async Task<CategoryDto> UpdateCategoryAsync(Guid id, CategoryUpsertRequest req)
    {
        var cat = await _db.Categories.FirstOrDefaultAsync(c => c.Id == id) ?? throw AppException.NotFound("التصنيف غير موجود");
        if (req.ParentId == id) throw AppException.BadRequest("لا يمكن أن يكون التصنيف أبًا لنفسه");
        if (req.ParentId != null)
        {
            var parent = await _db.Categories.FirstOrDefaultAsync(c => c.Id == req.ParentId) ?? throw AppException.BadRequest("التصنيف الأب غير موجود");
            // prevent cycles
            var cursor = parent;
            var guard = 0;
            while (cursor != null && guard++ < 100)
            {
                if (cursor.ParentId == id) throw AppException.BadRequest("لا يمكن نقل التصنيف تحت أحد أبنائه");
                cursor = cursor.ParentId == null ? null : await _db.Categories.FirstOrDefaultAsync(c => c.Id == cursor.ParentId);
            }
        }
        cat.Name = (req.Name ?? "").Trim();
        cat.Description = req.Description;
        cat.ParentId = req.ParentId;
        cat.Color = string.IsNullOrWhiteSpace(req.Color) ? cat.Color : req.Color;
        cat.Icon = req.Icon;
        cat.Weight = req.Weight <= 0 ? 1 : req.Weight;
        cat.SortOrder = req.SortOrder;
        cat.IsActive = req.IsActive;
        cat.CustomFieldsJson = req.CustomFieldsJson;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Category.Updated", "Category", cat.Id.ToString(), $"تعديل تصنيف {cat.Name}", req);
        return (await ListCategoriesAsync()).First(c => c.Id == cat.Id);
    }

    public async Task DeleteCategoryAsync(Guid id)
    {
        var cat = await _db.Categories.FirstOrDefaultAsync(c => c.Id == id) ?? throw AppException.NotFound("التصنيف غير موجود");
        if (await _db.Categories.AnyAsync(c => c.ParentId == id && !c.IsDeleted))
            throw AppException.Conflict("لا يمكن حذف تصنيف له تصنيفات فرعية. احذف أو انقل الفرعية أولًا");
        cat.IsDeleted = true;
        cat.IsActive = false;
        await _db.SaveChangesAsync();
        await _audit.LogAsync("Category.Deleted", "Category", id.ToString(), $"حذف تصنيف {cat.Name}");
    }

    // ───────────── Tags ─────────────
    public async Task<TagDto[]> ListTagsAsync()
    {
        var tags = await _db.Tags.AsNoTracking().OrderBy(t => t.Name).ToListAsync();
        return tags.Select(t => new TagDto(t.Id, t.Name, t.Color)).ToArray();
    }

    public async Task<List<Tag>> EnsureTagsAsync(string[] names)
    {
        var result = new List<Tag>();
        var companyId = _db.TenantId;
        foreach (var raw in names.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim()).Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var name = raw.Length > 80 ? raw[..80] : raw;
            var tag = await _db.Tags.IgnoreQueryFilters().FirstOrDefaultAsync(t => t.CompanyId == companyId && t.Name == name);
            if (tag == null)
            {
                tag = new Tag { CompanyId = companyId, Name = name };
                _db.Tags.Add(tag);
                await _db.SaveChangesAsync();
            }
            result.Add(tag);
        }
        return result;
    }
}
