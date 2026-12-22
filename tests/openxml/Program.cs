using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;

var validator = new OpenXmlValidator(FileFormatVersions.Office2019);
int checkedCount = 0;
bool workbooks = args.Contains("--workbooks");
foreach (var filename in args.Where(v => v != "--workbooks")) {
    // When a deck is open, shell globs can pick up its Office/WPS lock file.
    if (Path.GetFileName(filename).StartsWith("~$", StringComparison.Ordinal)) continue;
    checkedCount++;
    try {
        using var document = PresentationDocument.Open(filename, false);
        var errors = validator.Validate(document).ToList();
        Console.WriteLine($"{filename}  {document.PresentationPart?.Presentation.SlideIdList?.Count()} 页，{errors.Count} 个错误");
        if (errors.Count > 0) Environment.ExitCode = 1;
        foreach (var error in errors.Take(30)) {
            Console.Error.WriteLine($"{error.Part?.Uri} {error.Path?.XPath} {error.Description}");
        }
        if (workbooks) {
            foreach (var chart in document.PresentationPart!.SlideParts.SelectMany(s => s.ChartParts)) {
                var part = chart.EmbeddedPackagePart;
                if (part == null || !part.Uri.ToString().EndsWith(".xlsx",StringComparison.OrdinalIgnoreCase)) continue;
                using var stream = part.GetStream(FileMode.Open, FileAccess.Read);
                using var book = SpreadsheetDocument.Open(stream, false);
                var issues = validator.Validate(book).ToList();
                Console.WriteLine($"    {part.Uri}  {issues.Count} 个错误");
                if (issues.Count > 0) Environment.ExitCode = 1;
                foreach (var error in issues.Take(10)) {
                    Console.Error.WriteLine($"{error.Part?.Uri} {error.Path?.XPath} {error.Description}");
                }
            }
        }
    } catch (Exception error) {
        Console.Error.WriteLine($"{filename}  校验失败，{error.Message}");
        Environment.ExitCode = 1;
    }
}
if (checkedCount == 0) {
    Console.Error.WriteLine("请指定一个或多个 PPTX 文件");
    Environment.ExitCode = 1;
}
