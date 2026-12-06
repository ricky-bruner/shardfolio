<#
.SYNOPSIS
  Private backup of every shard image listed in the shard workbook.

.DESCRIPTION
  Reads the "Item Code" and "Image URL" columns from the catalog sheets of the
  workbook (no Excel needed), downloads each image into one folder, and names
  each file by its item code, e.g. CP-NF-U1-SD.jpg.

  - Safe to re-run: images already downloaded are skipped, so a second run only
    fetches new shards or ones that failed before.
  - Writes manifest.csv in the backup folder: item code, sheet, URL, file,
    status, size, SHA-256 and date for every image.
  - Waits a little between downloads so it doesn't hammer Displate's servers.
  - Fetches full-size originals. Displate's CDN reads the size from the URL
    (cdn.displate.com/artwork/270x380/...) and, when asked for more than the
    original, returns the original upload (2057x2880 for the shards tested).
    The script asks for 4000x5600 to get that. Limited Drop images
    (.../static.displate.com/shards/...) have no size in the URL and come as
    they are. Use -AsListed to keep the sheet's sizes instead.

  The backup is for your own machine only. Keep the folder out of the git repo.

.EXAMPLE
  .\backup-shard-images.ps1 -Workbook "$HOME\Downloads\Ricky Displate Shard Details.xlsx"

.EXAMPLE
  # Just list what would be downloaded, without downloading anything
  .\backup-shard-images.ps1 -Workbook "...\Ricky Displate Shard Details.xlsx" -ListOnly
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Workbook,

    # Where the images go. Created if it doesn't exist.
    [string]$OutputDir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Displate Shard Image Backup'),

    # Sheets that hold catalog rows.
    [string[]]$Sheets = @('General', 'Limited Drops', 'Event Exclusives'),

    # Milliseconds to wait between downloads.
    [int]$DelayMs = 400,

    # Only list the images found; download nothing.
    [switch]$ListOnly,

    # Stop after this many downloads (0 = no limit). Handy for a test run.
    [int]$Limit = 0,

    # Download again even if the file already exists.
    [switch]$Force,

    # Keep the size written in the sheet's URL (e.g. 270x380) instead of
    # fetching the full-size original.
    [switch]$AsListed
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# ---------- read the workbook (an .xlsx is a zip of XML files) ----------

function Read-ZipEntryText($zip, [string]$path) {
    $entry = $zip.GetEntry($path)
    if (-not $entry) { return $null }
    $reader = New-Object System.IO.StreamReader($entry.Open(), [Text.Encoding]::UTF8)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Get-ColumnLetters([string]$cellRef) {
    return ($cellRef -replace '\d', '')
}

function Get-CellText($cell, $sharedStrings) {
    $type = $cell.GetAttribute('t')
    if ($type -eq 'inlineStr') { return $cell.InnerText }
    $v = $cell.v
    if ($null -eq $v) { return '' }
    if ($v -isnot [string]) { $v = $v.InnerText }
    if ($type -eq 's') { return $sharedStrings[[int]$v] }
    return $v
}

$workbookPath = (Resolve-Path -LiteralPath $Workbook).Path
# Open read-only and allow Excel to keep the file open at the same time.
$stream = New-Object System.IO.FileStream($workbookPath, 'Open', 'Read', 'ReadWrite')
$zip = New-Object System.IO.Compression.ZipArchive($stream, 'Read')

$items = New-Object System.Collections.Generic.List[object]
try {
    # Shared strings: most text cells point into this list.
    $sharedStrings = @()
    $ssText = Read-ZipEntryText $zip 'xl/sharedStrings.xml'
    if ($ssText) {
        $ssXml = [xml]$ssText
        $sharedStrings = @($ssXml.sst.si | ForEach-Object { $_.InnerText })
    }

    # Map sheet names to their XML files.
    $wbXml = [xml](Read-ZipEntryText $zip 'xl/workbook.xml')
    $relsXml = [xml](Read-ZipEntryText $zip 'xl/_rels/workbook.xml.rels')
    $relTarget = @{}
    foreach ($rel in $relsXml.Relationships.Relationship) { $relTarget[$rel.Id] = $rel.Target }

    foreach ($sheetName in $Sheets) {
        $sheet = $wbXml.workbook.sheets.sheet | Where-Object { $_.name -eq $sheetName }
        if (-not $sheet) { Write-Warning "Sheet '$sheetName' not found in the workbook; skipping it."; continue }
        $rid = $sheet.GetAttribute('id', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships')
        $target = $relTarget[$rid] -replace '^/?xl/', ''
        $sheetXml = [xml](Read-ZipEntryText $zip ("xl/" + $target))

        $rows = @($sheetXml.worksheet.sheetData.row)
        if ($rows.Count -eq 0) { continue }

        # Find the two columns by their header text, so moving columns doesn't break this.
        $codeCol = $null; $urlCol = $null
        foreach ($c in @($rows[0].c)) {
            $h = (Get-CellText $c $sharedStrings).Trim()
            if ($h -eq 'Item Code') { $codeCol = Get-ColumnLetters $c.r }
            if ($h -eq 'Image URL') { $urlCol = Get-ColumnLetters $c.r }
        }
        if (-not $codeCol -or -not $urlCol) {
            Write-Warning "Sheet '$sheetName' has no 'Item Code' or 'Image URL' header; skipping it."
            continue
        }

        foreach ($row in $rows | Select-Object -Skip 1) {
            $code = ''; $url = ''
            foreach ($c in @($row.c)) {
                $col = Get-ColumnLetters $c.r
                if ($col -eq $codeCol) { $code = (Get-CellText $c $sharedStrings).Trim() }
                elseif ($col -eq $urlCol) { $url = (Get-CellText $c $sharedStrings).Trim() }
            }
            if (-not $code) { continue }
            if ($url -and -not $AsListed) {
                # Ask for more than the original so the CDN returns the original itself.
                $url = $url -replace '(cdn\.displate\.com/artwork/)\d+x\d+/', '${1}4000x5600/'
            }
            $items.Add([pscustomobject]@{ ItemCode = $code; Sheet = $sheetName; Url = $url })
        }
    }
}
finally {
    $zip.Dispose(); $stream.Dispose()
}

# Item codes become file names, so they must be unique.
$dupes = $items | Group-Object ItemCode | Where-Object Count -gt 1
if ($dupes) {
    throw ("Duplicate item codes in the workbook: " + (($dupes | ForEach-Object Name) -join ', '))
}

Write-Host ("Found {0} shards across {1} sheet(s); {2} have no Image URL." -f `
    $items.Count, (($items | Select-Object -ExpandProperty Sheet -Unique) | Measure-Object).Count, `
    (@($items | Where-Object { -not $_.Url })).Count)

if ($ListOnly) {
    $items | Format-Table ItemCode, Sheet, Url -AutoSize | Out-String -Width 400 | Write-Host
    return
}

# ---------- download ----------

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$manifestPath = Join-Path $OutputDir 'manifest.csv'

# Keep earlier results for shards this run doesn't touch (e.g. after -Limit).
$manifest = @{}
if (Test-Path -LiteralPath $manifestPath) {
    foreach ($m in Import-Csv -LiteralPath $manifestPath) { $manifest[$m.ItemCode] = $m }
}

$invalid = [IO.Path]::GetInvalidFileNameChars()
$downloaded = 0; $skipped = 0; $failed = 0; $noUrl = 0; $attempted = 0

foreach ($item in $items) {
    if (-not $item.Url) {
        $noUrl++
        $manifest[$item.ItemCode] = [pscustomobject]@{ ItemCode = $item.ItemCode; Sheet = $item.Sheet; Url = ''; File = ''; Status = 'no url'; Bytes = ''; Sha256 = ''; CheckedAt = (Get-Date -Format s) }
        continue
    }

    $ext = [IO.Path]::GetExtension(([Uri]$item.Url).AbsolutePath)
    if (-not $ext -or $ext.Length -gt 5) { $ext = '.jpg' }
    $safeCode = -join ($item.ItemCode.ToCharArray() | ForEach-Object { if ($invalid -contains $_) { '_' } else { $_ } })
    $fileName = $safeCode + $ext.ToLower()
    $filePath = Join-Path $OutputDir $fileName

    $prev = $manifest[$item.ItemCode]
    # A file saved from a different URL (e.g. an earlier thumbnail run) is replaced.
    $urlChanged = $prev -and $prev.Url -and $prev.Url -ne $item.Url
    if ((Test-Path -LiteralPath $filePath) -and -not $Force -and -not $urlChanged) {
        $skipped++
        if (-not $prev -or $prev.Status -ne 'ok') {
            $fi = Get-Item -LiteralPath $filePath
            $manifest[$item.ItemCode] = [pscustomobject]@{ ItemCode = $item.ItemCode; Sheet = $item.Sheet; Url = $item.Url; File = $fileName; Status = 'ok'; Bytes = $fi.Length; Sha256 = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash; CheckedAt = (Get-Date -Format s) }
        }
        continue
    }

    if ($Limit -gt 0 -and $attempted -ge $Limit) { break }
    $attempted++

    $tmp = "$filePath.part"
    $status = 'ok'
    $ok = $false
    for ($try = 1; $try -le 3 -and -not $ok; $try++) {
        try {
            $resp = Invoke-WebRequest -Uri $item.Url -OutFile $tmp -UseBasicParsing -PassThru -TimeoutSec 60 -UserAgent 'shard-image-backup/1.0'
            $ctype = [string]$resp.Headers['Content-Type']
            if ($ctype -and $ctype -notlike 'image/*') { throw "not an image (Content-Type: $ctype)" }
            if ((Get-Item -LiteralPath $tmp).Length -eq 0) { throw 'empty file' }
            Move-Item -LiteralPath $tmp -Destination $filePath -Force
            $ok = $true
        }
        catch {
            $status = "failed: $($_.Exception.Message)"
            if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
            # A 404 or 410 won't fix itself; don't retry those.
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -in 404, 410) { break }
            Start-Sleep -Milliseconds (1000 * $try)
        }
    }

    if ($ok) {
        $downloaded++
        $fi = Get-Item -LiteralPath $filePath
        $manifest[$item.ItemCode] = [pscustomobject]@{ ItemCode = $item.ItemCode; Sheet = $item.Sheet; Url = $item.Url; File = $fileName; Status = 'ok'; Bytes = $fi.Length; Sha256 = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash; CheckedAt = (Get-Date -Format s) }
        Write-Host ("[{0}/{1}] {2}" -f ($downloaded + $skipped + $failed + $noUrl), $items.Count, $fileName)
    }
    else {
        $failed++
        $manifest[$item.ItemCode] = [pscustomobject]@{ ItemCode = $item.ItemCode; Sheet = $item.Sheet; Url = $item.Url; File = ''; Status = $status; Bytes = ''; Sha256 = ''; CheckedAt = (Get-Date -Format s) }
        Write-Warning ("{0}: {1}" -f $item.ItemCode, $status)
    }

    Start-Sleep -Milliseconds $DelayMs
}

$manifest.Values | Sort-Object Sheet, ItemCode | Export-Csv -LiteralPath $manifestPath -NoTypeInformation -Encoding UTF8

Write-Host ''
Write-Host "Downloaded: $downloaded   Already had: $skipped   Failed: $failed   No URL: $noUrl"
Write-Host "Backup folder: $OutputDir"
Write-Host "Manifest:      $manifestPath"
if ($failed -gt 0) { Write-Host 'Re-run the script to retry the failed ones; finished files are skipped.' }
