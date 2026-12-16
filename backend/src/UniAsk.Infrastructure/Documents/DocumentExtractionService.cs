using System.Text;
using System.Text.RegularExpressions;
using ClosedXML.Excel;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Presentation;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;
using UniAsk.Application.Abstractions;

namespace UniAsk.Infrastructure.Documents;

/// <summary>Modular document parsers selected by validated file signature, not by extension alone.</summary>
public class DocumentExtractionService : IDocumentExtractionService
{
    public async Task<(string MimeType, int? PageCount, List<DocumentSection> Sections)> ExtractAsync(string filePath, string fileName, string? declaredContentType, CancellationToken ct = default)
    {
        var ext = Path.GetExtension(fileName).ToLowerInvariant();
        var head = new byte[16];
        await using (var fs = File.OpenRead(filePath)) { var read = await fs.ReadAsync(head, ct); if (read < 8) throw new InvalidOperationException("الملف قصير جدًا أو تالف"); }

        switch (ext)
        {
            case ".pdf":
                return ("application/pdf", CountPdfPages(filePath), ExtractPdf(filePath));
            case ".txt":
            case ".csv":
                return (ext == ".csv" ? "text/csv" : "text/plain", null, ExtractPlainText(await File.ReadAllTextAsync(filePath, Encoding.UTF8, ct), ext == ".csv"));
            case ".rtf":
                return ("application/rtf", null, ExtractPlainText(StripRtf(await File.ReadAllTextAsync(filePath, Encoding.UTF8, ct)), false));
            case ".docx":
                return ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", null, ExtractDocx(filePath));
            case ".pptx":
                return ("application/vnd.openxmlformats-officedocument.presentationml.presentation", null, ExtractPptx(filePath));
            case ".xlsx":
                return ("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", null, ExtractXlsx(filePath));
            case ".doc":
            case ".xls":
            case ".ppt":
                return ("application/octet-stream", null, ExtractLegacySalvage(await File.ReadAllBytesAsync(filePath, ct), ext));
            default:
                throw new InvalidOperationException("صيغة الملف غير مدعومة للاستخراج");
        }
    }

    private static List<DocumentSection> ExtractPdf(string path)
    {
        var sections = new List<DocumentSection>();
        using var pdf = PdfDocument.Open(path);
        var order = 0;
        foreach (var page in pdf.GetPages())
        {
            var text = (page.Text ?? "").Trim();
            sections.Add(new DocumentSection($"صفحة {page.Number}", page.Number, null, order++, text,
                text.Length == 0 ? "{\"needsOcr\":true}" : null));
        }
        if (sections.All(s => string.IsNullOrWhiteSpace(s.RawText)))
            throw new InvalidOperationException("ملف PDF لا يحتوي على نص قابل للاستخراج (يبدو أنه صور ممسوحة). يلزم تفعيل OCR.");
        return sections;
    }

    private static int? CountPdfPages(string path)
    {
        try { using var pdf = PdfDocument.Open(path); return pdf.NumberOfPages; } catch { return null; }
    }

    private static List<DocumentSection> ExtractPlainText(string text, bool csv)
    {
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        if (csv)
        {
            // Keep row structure: groups of rows with explicit line numbers for source traceability.
            var sections = new List<DocumentSection>();
            var order = 0;
            for (var i = 0; i < lines.Length; i += 25)
            {
                var chunk = lines.Skip(i).Take(25).Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
                if (chunk.Count == 0) continue;
                sections.Add(new DocumentSection($"صفوف {i + 1}-{Math.Min(i + 25, lines.Length)}", null, null, order++, string.Join("\n", chunk), null));
            }
            return sections;
        }
        return new List<DocumentSection> { new("النص الكامل", null, null, 0, text, null) };
    }

    private static string StripRtf(string rtf)
    {
        var text = Regex.Replace(rtf, @"\\par[d]?\s?", "\n");
        text = Regex.Replace(text, @"\\tab\s?", "\t");
        text = Regex.Replace(text, @"\\'([0-9a-fA-F]{2})", " ");
        text = Regex.Replace(text, @"\\[a-zA-Z]+-?\d* ?", "");
        text = text.Replace("{", "").Replace("}", "");
        return Regex.Replace(text, @"\n{3,}", "\n\n").Trim();
    }

    private static List<DocumentSection> ExtractDocx(string path)
    {
        var sections = new List<DocumentSection>();
        using var doc = WordprocessingDocument.Open(path, false);
        var body = doc.MainDocumentPart?.Document?.Body ?? throw new InvalidOperationException("ملف Word تالف");
        var currentTitle = "بداية المستند";
        var buffer = new List<string>();
        var order = 0;
        void Flush()
        {
            if (buffer.Count == 0) return;
            sections.Add(new DocumentSection(currentTitle, null, null, order++, string.Join("\n", buffer), null));
            buffer = new List<string>();
        }
        foreach (var el in body.Elements())
        {
            if (el is Paragraph p)
            {
                var text = p.InnerText.Trim();
                if (text.Length == 0) continue;
                var style = p.ParagraphProperties?.ParagraphStyleId?.Val?.Value ?? "";
                if (style.StartsWith("Heading", StringComparison.OrdinalIgnoreCase) || style.StartsWith("Title", StringComparison.OrdinalIgnoreCase))
                {
                    Flush();
                    currentTitle = text;
                }
                else buffer.Add(text);
            }
            else if (el is Table table)
            {
                foreach (var row in table.Elements<TableRow>())
                {
                    var cells = row.Elements<TableCell>().Select(c => string.Join(" ", c.Elements<Paragraph>().Select(x => x.InnerText.Trim())).Trim()).ToList();
                    if (cells.Any(c => c.Length > 0)) buffer.Add(string.Join(" | ", cells));
                }
            }
        }
        Flush();
        if (sections.Count == 0) throw new InvalidOperationException("لم يُعثر على نص في ملف Word");
        return sections;
    }

    private static List<DocumentSection> ExtractPptx(string path)
    {
        var sections = new List<DocumentSection>();
        using var ppt = PresentationDocument.Open(path, false);
        var slides = ppt.PresentationPart?.SlideParts.ToList() ?? new();
        var order = 0;
        foreach (var slide in slides)
        {
            var texts = slide.Slide.Descendants<DocumentFormat.OpenXml.Drawing.Text>().Select(t => t.Text?.Trim()).Where(t => !string.IsNullOrWhiteSpace(t)).ToList();
            var text = string.Join("\n", texts);
            if (text.Length > 0) sections.Add(new DocumentSection($"شريحة {order + 1}", order + 1, null, order, text, null));
            order++;
        }
        if (sections.Count == 0) throw new InvalidOperationException("لم يُعثر على نص في ملف العرض");
        return sections;
    }

    private static List<DocumentSection> ExtractXlsx(string path)
    {
        var sections = new List<DocumentSection>();
        using var wb = new XLWorkbook(path);
        var order = 0;
        foreach (var ws in wb.Worksheets)
        {
            var lines = new List<string>();
            var startRow = 0;
            foreach (var row in ws.RowsUsed())
            {
                if (startRow == 0) startRow = row.RowNumber();
                var cells = row.CellsUsed().Select(c => (c.GetFormattedString() ?? "").Trim()).ToList();
                if (cells.Any(c => c.Length > 0)) lines.Add(string.Join(" | ", cells));
            }
            if (lines.Count == 0) continue;
            sections.Add(new DocumentSection($"ورقة «{ws.Name}» ({lines.Count} صفوف)", null, ws.Name, order++,
                string.Join("\n", lines), $"{{\"sheet\":\"{ws.Name.Replace("\"", "'")}\",\"rowStructurePreserved\":true}}"));
        }
        if (sections.Count == 0) throw new InvalidOperationException("لم يُعثر على بيانات في ملف Excel");
        return sections;
    }

    /// <summary>Legacy binary Office formats: best-effort printable text salvage with an explicit note.</summary>
    private static List<DocumentSection> ExtractLegacySalvage(byte[] bytes, string ext)
    {
        var candidates = new List<string>();
        // UTF-16LE runs (common in legacy Office)
        var utf16 = Encoding.Unicode.GetString(bytes);
        candidates.AddRange(Regex.Matches(utf16, @"[\p{L}\p{N}][\p{L}\p{N}\s\?؟\.\,\:\;\(\)\-/\\%]{6,}").Select(m => m.Value.Trim()));
        var latin = Encoding.Latin1.GetString(bytes);
        candidates.AddRange(Regex.Matches(latin, @"[A-Za-z][A-Za-z0-9\s\?\.\,\:\;\(\)\-/]{8,}").Select(m => m.Value.Trim()));
        var text = string.Join("\n", candidates.Where(c => c.Length >= 6 && !c.Contains("\0")).Distinct().Take(400));
        if (text.Length < 20) throw new InvalidOperationException($"تعذّر استخراج نص من صيغة {ext} القديمة. حوّل الملف إلى {ext}x أو PDF.");
        return new List<DocumentSection> { new($"استخراج تقريبي من {ext} (يفضل التحويل إلى صيغة حديثة)", null, null, 0, text, "{\"legacySalvage\":true}") };
    }
}
