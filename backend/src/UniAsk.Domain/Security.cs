namespace UniAsk.Domain;

/// <summary>Granular permission keys. Roles map to sets of these; nothing is hardcoded in pages.</summary>
public static class Permissions
{
    public const string FormsView = "forms.view";
    public const string FormsEdit = "forms.edit";
    public const string FormsPublish = "forms.publish";
    public const string QuestionsManage = "questions.manage";
    public const string CategoriesManage = "categories.manage";
    public const string DepartmentsManage = "departments.manage";
    public const string ParticipantsView = "participants.view";
    public const string ResponsesView = "responses.view";
    public const string SessionsLive = "sessions.live";
    public const string AnalyticsView = "analytics.view";
    public const string ReportsExport = "reports.export";
    public const string AuditView = "audit.view";
    public const string UsersManage = "users.manage";
    public const string SettingsManage = "settings.manage";
    public const string AiImportRun = "aiimport.run";

    public static readonly string[] All =
    {
        FormsView, FormsEdit, FormsPublish, QuestionsManage, CategoriesManage, DepartmentsManage,
        ParticipantsView, ResponsesView, SessionsLive, AnalyticsView, ReportsExport,
        AuditView, UsersManage, SettingsManage, AiImportRun
    };
}

public static class SystemRoles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string CompanyAdmin = "CompanyAdmin";
    public const string DepartmentManager = "DepartmentManager";
    public const string Analyst = "Analyst";
    /// <summary>System-only role for per-form viewer accounts. Never assignable to normal users.</summary>
    public const string FormViewer = "FormViewer";

    public static readonly string[] CompanyRoleKeys = { CompanyAdmin, DepartmentManager, Analyst };

    public static readonly string[] HiddenRoleKeys = { FormViewer };

    public static readonly Dictionary<string, string[]> DefaultPermissions = new()
    {
        [CompanyAdmin] = Permissions.All,
        [DepartmentManager] = new[]
        {
            Permissions.FormsView, Permissions.ParticipantsView, Permissions.ResponsesView,
            Permissions.SessionsLive, Permissions.AnalyticsView, Permissions.ReportsExport
        },
        [Analyst] = new[]
        {
            Permissions.FormsView, Permissions.ResponsesView, Permissions.AnalyticsView,
            Permissions.ReportsExport, Permissions.AuditView
        },
        [FormViewer] = new[]
        {
            Permissions.ResponsesView, Permissions.AnalyticsView
        }
    };
}
