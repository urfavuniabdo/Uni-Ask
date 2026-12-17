using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using UniAsk.Application.Abstractions;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Ai;
using UniAsk.Infrastructure.Background;
using UniAsk.Infrastructure.Documents;
using UniAsk.Infrastructure.Persistence;
using UniAsk.Infrastructure.Realtime;
using UniAsk.Infrastructure.Security;
using UniAsk.Infrastructure.Services;
using UniAsk.Infrastructure.Storage;
using UniAsk.Infrastructure.Tenancy;

namespace UniAsk.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddUniAsk(this IServiceCollection services, IConfiguration config)
    {
        services.AddHttpContextAccessor();
        services.AddScoped<TenantContext>();
        services.AddScoped<ITenantContext>(sp => sp.GetRequiredService<TenantContext>());

        var provider = config["Database:Provider"] ?? "SqlServer";
        var connection = config.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("ConnectionStrings:DefaultConnection is required");
        services.AddDbContext<UniAskDbContext>(options =>
        {
            if (string.Equals(provider, "Sqlite", StringComparison.OrdinalIgnoreCase))
                options.UseSqlite(connection);
            else
                options.UseSqlServer(connection, sql => sql.MigrationsAssembly(typeof(UniAskDbContext).Assembly.GetName().Name));
        });

        services.AddIdentity<AppUser, AppRole>(options =>
            {
                options.Password.RequiredLength = 8;
                options.Password.RequireNonAlphanumeric = false;
                options.Password.RequireDigit = true;
                options.Password.RequireUppercase = false;
                options.User.RequireUniqueEmail = true;
                options.Lockout.MaxFailedAccessAttempts = 8;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
            })
            .AddEntityFrameworkStores<UniAskDbContext>()
            .AddDefaultTokenProviders();

        services.AddDataProtection();
        services.AddHttpClient("ai");
        services.AddMemoryCache();

        // Security & tenant-infrastructure services
        services.AddScoped<IJwtTokenService, JwtTokenService>();
        services.AddScoped<IPermissionService, PermissionService>();
        services.AddScoped<IAuditService, AuditService>();
        services.AddScoped<IFileStorage, FileStorageService>();
        services.AddScoped<IDocumentExtractionService, DocumentExtractionService>();
        services.AddScoped<IAiProvider, OpenAiCompatibleProvider>();
        services.AddScoped<IAiProviderResolver, AiProviderResolver>();
        services.AddScoped<IRealtimeNotifier, RealtimeNotifier>();

        // Business services
        services.AddScoped<AuthService>();
        services.AddScoped<CompanyService>();
        services.AddScoped<TaxonomyService>();
        services.AddScoped<QuestionBankService>();
        services.AddScoped<FormService>();
        services.AddScoped<FormShareService>();
        services.AddScoped<PublicParticipationService>();
        services.AddScoped<SessionAdminService>();
        services.AddScoped<AnalyticsService>();
        services.AddScoped<ExportService>();
        services.AddScoped<ImportService>();
        services.AddScoped<ImportProcessor>();

        services.AddSingleton<BackgroundQueue>();
        services.AddSingleton<IBackgroundQueue>(sp => sp.GetRequiredService<BackgroundQueue>());
        services.AddHostedService<ImportProcessorService>();
        services.AddHostedService<SessionMonitorService>();

        return services;
    }
}
