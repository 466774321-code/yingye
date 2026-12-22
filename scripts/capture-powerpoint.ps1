# Windows desktop PowerPoint. Run in a signed-in interactive session.
# Read only, no UI clicking and no change to the source document.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$InputFile,
    [Parameter(Mandatory = $true)][string]$OutputFolder,
    [switch]$RoundTrip
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-YingyeDigest([string]$File) {
    return (Get-FileHash -Algorithm SHA256 -LiteralPath $File).Hash.ToLowerInvariant()
}
function Get-YingyeFontSet {
    $fonts = New-Object System.Drawing.Text.InstalledFontCollection
    $digest = [System.Security.Cryptography.SHA256]::Create()
    try {
        $names = ($fonts.Families | ForEach-Object { $_.Name } | Sort-Object -Unique) -join '|'
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($names)
        return [System.BitConverter]::ToString($digest.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant()
    } finally {
        $digest.Dispose()
        $fonts.Dispose()
    }
}
function Export-YingyePages($App, [string]$File, [string]$Folder, [bool]$MakeCopy) {
    $before = Get-YingyeDigest $File
    $doc = $null
    $previous = $App.AutomationSecurity
    try {
        try {
            $App.AutomationSecurity = 3
            # Open an untitled, read-only copy, with no presentation window.
            $doc = $App.Presentations.Open($File, -1, -1, 0)
        } finally {
            $App.AutomationSecurity = $previous
        }
        $ratio = $doc.PageSetup.SlideWidth / $doc.PageSetup.SlideHeight
        if ([Math]::Abs($ratio - 16 / 9) -gt 0.002) { throw 'Expected a 16:9 deck.' }
        $count = $doc.Slides.Count
        $shots = @()
        for ($index = 0; $index -lt $count; $index++) {
            $slide = $doc.Slides.Item($index + 1)
            if ($slide.SlideIndex -ne ($index + 1)) { throw 'Unexpected slide index.' }
            $name = '{0:D3}.png' -f ($index + 1)
            $target = Join-Path $Folder $name
            $slide.Export($target, 'PNG', 1280, 720)
            $image = [System.Drawing.Image]::FromFile($target)
            try {
                if ($image.Width -ne 1280 -or $image.Height -ne 720) { throw 'Unexpected capture size.' }
            } finally {
                $image.Dispose()
            }
            $shots += [ordered]@{
                index = $index; file = $name; sha256 = (Get-YingyeDigest $target)
                slideId = [int]$slide.SlideID; mainEffects = [int]$slide.TimeLine.MainSequence.Count
                interactiveSequences = [int]$slide.TimeLine.InteractiveSequences.Count
            }
        }
        if ($MakeCopy) {
            # 24 = ppSaveAsOpenXMLPresentation
            $doc.SaveCopyAs((Join-Path $Folder 'roundtrip.pptx'), 24)
        }
        if ($before -ne (Get-YingyeDigest $File)) { throw 'The source changed during capture.' }
        $display = [System.Windows.Forms.Screen]::PrimaryScreen
        $envInfo = [ordered]@{
            os = [Environment]::OSVersion.VersionString
            locale = [System.Globalization.CultureInfo]::CurrentUICulture.Name
            screen = @($display.Bounds.Width, $display.Bounds.Height)
            fontSet = Get-YingyeFontSet
        }
        $manifest = [ordered]@{
            version = 1; application = 'Microsoft PowerPoint'
            build = "$($App.Version).$($App.Build)"
            method = 'Slide.Export'; width = 1280; height = 720
            environment = $envInfo
            fingerprint = $before; count = $count; screens = $shots
            actions = 'NOT_RUN'; capturedAt = [DateTime]::UtcNow.ToString('o')
        }
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText((Join-Path $Folder 'manifest.json'), ($manifest | ConvertTo-Json -Depth 6), $utf8)
    } finally {
        if ($null -ne $doc) {
            $doc.Saved = -1
            $doc.Close()
        }
    }
}
if ($env:OS -ne 'Windows_NT' -or ![Environment]::UserInteractive) {
    throw 'HOST_NOT_RUN. Run from a signed-in Windows desktop.'
}
$file = (Get-Item -LiteralPath $InputFile).FullName
if ([System.IO.Path]::GetExtension($file) -ine '.pptx') { throw 'Expected a local PPTX file.' }
$folder = [System.IO.Path]::GetFullPath($OutputFolder)
if ((Test-Path -LiteralPath $folder) -and @(Get-ChildItem -LiteralPath $folder -Force).Count -gt 0) {
    throw 'Output folder must be empty.'
}
[void][System.IO.Directory]::CreateDirectory($folder)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$running = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
$app = $null
try {
    $app = New-Object -ComObject PowerPoint.Application
    Export-YingyePages $app $file $folder $RoundTrip.IsPresent
    if ($RoundTrip) {
        $reopened = Join-Path $folder 'reopened'
        [void][System.IO.Directory]::CreateDirectory($reopened)
        Export-YingyePages $app (Join-Path $folder 'roundtrip.pptx') $reopened $false
    }
} finally {
    if ($null -ne $app) {
        if (!$running -and $app.Presentations.Count -eq 0) { $app.Quit() }
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    }
}
