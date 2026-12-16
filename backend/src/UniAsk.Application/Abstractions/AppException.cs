namespace UniAsk.Application.Abstractions;

public class AppException : Exception
{
    public int StatusCode { get; }

    public AppException(string message, int statusCode = 400) : base(message)
    {
        StatusCode = statusCode;
    }

    public static AppException BadRequest(string message) => new(message, 400);
    public static AppException Unauthorized(string message = "غير مصرح لك") => new(message, 401);
    public static AppException Forbidden(string message = "ليس لديك صلاحية لهذا الإجراء") => new(message, 403);
    public static AppException NotFound(string message = "العنصر غير موجود") => new(message, 404);
    public static AppException Conflict(string message) => new(message, 409);
}

public static class Paging
{
    public const int MaxPageSize = 200;

    public static (int page, int size) Normalize(int? page, int? pageSize, int defaultSize = 20)
    {
        var p = Math.Max(1, page ?? 1);
        var s = Math.Clamp(pageSize ?? defaultSize, 1, MaxPageSize);
        return (p, s);
    }
}
