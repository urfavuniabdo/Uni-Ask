using System.Security.Cryptography;
using Microsoft.Extensions.Configuration;
using UniAsk.Application.Abstractions;
using UniAsk.Domain.Entities;
using UniAsk.Infrastructure.Persistence;

namespace UniAsk.Infrastructure.Storage;

/// <summary>Validates real file content (magic bytes), stores files per tenant, and records metadata.</summary>
public class FileStorageService : IFileStorage
{
    public const long MaxFileSizeBytes = 25 * 1024 * 1024;

    private static readonly Dictionary<string, string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".gif"] = "image/gif", [".webp"] = "image/webp",
        [".pdf"] = "application/pdf", [".txt"] = "text/plain", [".csv"] = "text/csv", [".rtf"] = "application/rtf",
        [".doc"] = "application/msword", [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xls"] = "application/vnd.ms-excel", [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        [".ppt"] = "application/vnd.ms-powerpoint", [".pptx"] = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    };

    private static readonly HashSet<string> ImagePurposeExtensions = new(StringComparer.OrdinalIgnoreCase) { ".png", ".jpg", ".jpeg", ".gif", ".webp" };
    private static readonly HashSet<string> DocumentExtensions = new(StringComparer.OrdinalIgnoreCase) { ".pdf", ".txt", ".csv", ".rtf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx" };
    private static readonly HashSet<string> AnswerUploadExtensions = new(StringComparer.OrdinalIgnoreCase) { ".png", ".jpg", ".jpeg", ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".txt", ".csv" };

    private readonly UniAskDbContext _db;
    private readonly string _root;

    public FileStorageService(UniAskDbContext db, IConfiguration config)
    {
        _db = db;
        _root = config["Storage:Root"] ?? Path.Combine(Directory.GetCurrentDirectory(), "App_Data");
    }

    public async Task<FileUpload> SaveAsync(Guid companyId, Stream content, string originalName, string? contentType, string purpose, bool isPublic, Guid? userId, CancellationToken ct = default)
    {
        originalName = Path.GetFileName(originalName ?? "file");
        var ext = Path.GetExtension(originalName).ToLowerInvariant();
        if (!AllowedExtensions.TryGetValue(ext, out var canonicalMime))
            throw AppException.BadRequest("نوع الملف غير مسموح به");

        var allowed = purpose switch
        {
            "import-document" => DocumentExtensions,
            "answer-upload" => AnswerUploadExtensions,
            _ => ImagePurposeExtensions
        };
        if (!allowed.Contains(ext)) throw AppException.BadRequest("نوع الملف غير مسموح به في هذا الحقل");

        using var ms = new MemoryStream();
        await content.CopyToAsync(ms, ct);
        if (ms.Length == 0) throw AppException.BadRequest("الملف فارغ");
        if (ms.Length > MaxFileSizeBytes) throw AppException.BadRequest("حجم الملف يتجاوز الحد الأقصى (25 ميجابايت)");
        var bytes = ms.ToArray();

        if (!ContentMatchesExtension(bytes, ext))
            throw AppException.BadRequest("محتوى الملف لا يطابق نوعه الفعلي");

        // Malware scanning hook: plug an AV engine here when available. Files stay quarantined-safe by type allow-list + content validation.
        var scanStatus = "NotAvailable";

        var companyFolder = companyId.ToString("N");
        var directory = Path.Combine(_root, "uploads", companyFolder, purpose);
        Directory.CreateDirectory(directory);
        var storedName = Guid.NewGuid().ToString("N") + ext;
        var fullPath = Path.Combine(directory, storedName);
        await File.WriteAllBytesAsync(fullPath, bytes, ct);

        var upload = new FileUpload
        {
            CompanyId = companyId, OriginalName = originalName.Length > 300 ? originalName[..300] : originalName,
            StoredPath = Path.Combine("uploads", companyFolder, purpose, storedName).Replace('\\', '/'),
            ContentType = canonicalMime, Extension = ext, SizeBytes = bytes.Length,
            Sha256 = Convert.ToHexString(SHA256.HashData(bytes)), Purpose = purpose, IsPublic = isPublic,
            ScanStatus = scanStatus, UploadedByUserId = userId
        };
        _db.FileUploads.Add(upload);
        await _db.SaveChangesAsync(ct);
        return upload;
    }

    public string? ResolvePath(FileUpload file)
    {
        var path = Path.GetFullPath(Path.Combine(_root, file.StoredPath));
        var rootFull = Path.GetFullPath(_root);
        return path.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) ? path : null;
    }

    public static bool ContentMatchesExtension(byte[] bytes, string ext)
    {
        bool startsWith(params byte[] sig) => bytes.Length >= sig.Length && sig.Select((b, i) => bytes[i] == b).All(x => x);
        return ext switch
        {
            ".png" => startsWith(0x89, 0x50, 0x4E, 0x47),
            ".jpg" or ".jpeg" => startsWith(0xFF, 0xD8, 0xFF),
            ".gif" => bytes.Length >= 4 && bytes[0] == 0x47 && bytes[1] == 0x49 && bytes[2] == 0x46 && bytes[3] == 0x38,
            ".webp" => bytes.Length >= 12 && startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] == 0x57 && bytes[9] == 0x45 && bytes[10] == 0x42 && bytes[11] == 0x50,
            ".pdf" => startsWith(0x25, 0x50, 0x44, 0x46),
            ".docx" or ".xlsx" or ".pptx" => startsWith(0x50, 0x4B, 0x03, 0x04),
            ".doc" or ".xls" or ".ppt" => startsWith(0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1),
            ".rtf" => bytes.Length >= 5 && startsWith(0x7B, 0x5C, 0x72, 0x74, 0x66),
            ".txt" or ".csv" => !bytes.Take(1024).Any(b => b == 0x00),
            _ => false
        };
    }
}
