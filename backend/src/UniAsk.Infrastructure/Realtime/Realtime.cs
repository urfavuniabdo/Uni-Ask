using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using UniAsk.Application.Abstractions;
using UniAsk.Infrastructure.Tenancy;

namespace UniAsk.Infrastructure.Realtime;

/// <summary>Company-scoped realtime hub. Clients only receive events for the company group they joined.</summary>
[Authorize]
public class LiveHub : Hub
{
    private readonly IServiceScopeFactory _scopeFactory;

    public LiveHub(IServiceScopeFactory scopeFactory) => _scopeFactory = scopeFactory;

    public static string GroupName(Guid companyId) => $"company:{companyId}";

    public async Task<bool> JoinCompany(Guid companyId)
    {
        var userId = Context.UserIdentifier;
        if (userId == null || !Guid.TryParse(userId, out var uid)) return false;
        using var scope = _scopeFactory.CreateScope();
        var tenant = (TenantContext)scope.ServiceProvider.GetRequiredService<ITenantContext>();
        tenant.UserId = uid;
        tenant.IsSuperAdmin = Context.User?.IsInRole(UniAsk.Domain.SystemRoles.SuperAdmin) == true;
        tenant.CompanyId = companyId;
        var permissions = scope.ServiceProvider.GetRequiredService<IPermissionService>();
        var allowed = await permissions.HasCompanyAccessAsync(uid, companyId);
        if (!allowed) return false;
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupName(companyId));
        return true;
    }

    public async Task LeaveCompany(Guid companyId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GroupName(companyId));
    }
}

public class RealtimeNotifier : IRealtimeNotifier
{
    private readonly IHubContext<LiveHub> _hub;

    public RealtimeNotifier(IHubContext<LiveHub> hub) => _hub = hub;

    public Task NotifySessionActivityAsync(Guid companyId, object payload) =>
        _hub.Clients.Group(LiveHub.GroupName(companyId)).SendAsync("activity", payload);

    public Task NotifyLiveStatsChangedAsync(Guid companyId) =>
        _hub.Clients.Group(LiveHub.GroupName(companyId)).SendAsync("statsChanged");

    public Task NotifyImportProgressAsync(Guid companyId, Guid jobId, string status, string? message = null) =>
        _hub.Clients.Group(LiveHub.GroupName(companyId)).SendAsync("importProgress", new { jobId, status, message });
}
