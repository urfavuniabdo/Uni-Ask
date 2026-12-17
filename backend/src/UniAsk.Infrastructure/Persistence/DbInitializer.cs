using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using UniAsk.Domain;
using UniAsk.Domain.Entities;

namespace UniAsk.Infrastructure.Persistence;

public static class DbInitializer
{
    public static async Task InitializeAsync(IServiceProvider services, IConfiguration config, ILogger logger)
    {
        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAskDbContext>();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<AppRole>>();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();

        if (db.Database.IsSqlServer()) await db.Database.MigrateAsync();
        else await db.Database.EnsureCreatedAsync();

        // Global identity role
        if (!await roleManager.RoleExistsAsync(SystemRoles.SuperAdmin))
            await roleManager.CreateAsync(new AppRole { Name = SystemRoles.SuperAdmin, Description = "مدير عام المنصة" });

        // System company role templates (including the hidden per-form viewer role)
        foreach (var key in SystemRoles.CompanyRoleKeys.Concat(SystemRoles.HiddenRoleKeys))
        {
            var role = await db.CompanyRoles.IgnoreQueryFilters().FirstOrDefaultAsync(r => r.CompanyId == null && r.Key == key);
            if (role == null)
            {
                role = new CompanyRole
                {
                    CompanyId = null, Key = key, IsSystem = true,
                    Name = key switch { SystemRoles.CompanyAdmin => "مدير الشركة", SystemRoles.DepartmentManager => "مدير قسم", SystemRoles.FormViewer => "مشرف إحصائيات", _ => "محلل بيانات" },
                    Description = "دور نظامي"
                };
                db.CompanyRoles.Add(role);
                foreach (var p in SystemRoles.DefaultPermissions[key])
                    db.RolePermissions.Add(new RolePermission { RoleId = role.Id, Permission = p });
                await db.SaveChangesAsync();
            }
        }

        // Global AI provider config (disabled by default; rules engine handles imports without it)
        if (!await db.AiProviderConfigs.AnyAsync(c => c.CompanyId == null))
        {
            db.AiProviderConfigs.Add(new AiProviderConfig { CompanyId = null, Provider = "none", IsEnabled = true });
            await db.SaveChangesAsync();
        }

        // Super admin account (only bootstrap account; no demo/business data is seeded)
        var superEmail = config["Seed:SuperAdminEmail"] ?? "admin@uniask.local";
        var superPassword = config["Seed:SuperAdminPassword"] ?? "Admin@12345";
        var superAdmin = await userManager.FindByEmailAsync(superEmail);
        if (superAdmin == null)
        {
            superAdmin = new AppUser { Email = superEmail, UserName = superEmail, FullName = "مدير المنصة", EmailConfirmed = true, IsActive = true };
            var created = await userManager.CreateAsync(superAdmin, superPassword);
            if (!created.Succeeded) throw new InvalidOperationException("Failed to create super admin: " + string.Join("; ", created.Errors.Select(e => e.Description)));
            await userManager.AddToRoleAsync(superAdmin, SystemRoles.SuperAdmin);
            logger.LogInformation("Seeded super admin {Email}", superEmail);
        }
    }
}
