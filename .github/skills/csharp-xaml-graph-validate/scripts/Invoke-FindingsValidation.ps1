# csharp-xaml-graph: generated AI script; edits are replaced on the next update.
<#
.SYNOPSIS
    Collects every finding from the C#/XAML Dependency Graph extension for validation.

.DESCRIPTION
    Runs the headless CLI in --validate-all mode, writes the snapshot the validation skill reads, and
    prints the finding count per feature. Nothing about a repository is hardcoded: every path is a
    parameter or is discovered at run time.

.PARAMETER RepoPath
    Repository to analyse. Defaults to the current directory.

.PARAMETER CliPath
    Path to out/query.js. Defaults to $env:CSHARP_XAML_GRAPH_CLI, then a local out/query.js, then the
    newest installed extension folder that ships one.

.PARAMETER OutFile
    Snapshot to write. Defaults to csharp-xaml-graph.snapshot.json in the repository.

.EXAMPLE
    pwsh -File Invoke-FindingsValidation.ps1 -RepoPath .

.EXAMPLE
    pwsh -File Invoke-FindingsValidation.ps1 -RepoPath C:\src\repo -OutFile D:\snap.json
#>
[CmdletBinding()]
param(
    [Parameter()][string]$RepoPath = (Get-Location).Path,
    [Parameter()][string]$CliPath,
    [Parameter()][string]$OutFile
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-Cli {
    param([string]$Explicit)

    if ($Explicit) {
        if (-not (Test-Path -LiteralPath $Explicit)) { throw "CLI not found: $Explicit" }
        return (Resolve-Path -LiteralPath $Explicit).Path
    }

    if ($env:CSHARP_XAML_GRAPH_CLI -and (Test-Path -LiteralPath $env:CSHARP_XAML_GRAPH_CLI)) {
        return (Resolve-Path -LiteralPath $env:CSHARP_XAML_GRAPH_CLI).Path
    }

    $local = Join-Path (Get-Location) 'out/query.js'
    if (Test-Path -LiteralPath $local) { return (Resolve-Path -LiteralPath $local).Path }

    $roots = @(
        $env:VSCODE_EXTENSIONS,
        (Join-Path $HOME '.vscode/extensions'),
        (Join-Path $HOME '.vscode-insiders/extensions'),
        (Join-Path $HOME '.vscode-server/extensions')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }

    foreach ($root in $roots) {
        $folders = Get-ChildItem -LiteralPath $root -Directory -Filter '*csharp-xaml-graph*' -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($folder in $folders) {
            $candidate = Join-Path $folder.FullName 'out/query.js'
            if (Test-Path -LiteralPath $candidate) { return $candidate }
        }
    }

    throw 'out/query.js not found. Build it with npm run compile in the extension checkout, pass -CliPath, or set CSHARP_XAML_GRAPH_CLI.'
}

function Get-Count {
    param($Object, [string]$Name)

    if ($null -eq $Object) { return 0 }
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return 0 }
    return @($property.Value).Count
}

if (-not (Test-Path -LiteralPath $RepoPath)) { throw "Repository not found: $RepoPath" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'node is not on PATH, so the headless CLI cannot run.'
}

$repository = (Resolve-Path -LiteralPath $RepoPath).Path
$cli = Resolve-Cli -Explicit $CliPath
if (-not $OutFile) { $OutFile = Join-Path $repository 'csharp-xaml-graph.snapshot.json' }

$outDirectory = Split-Path -Parent $OutFile
if ($outDirectory -and -not (Test-Path -LiteralPath $outDirectory)) {
    throw "Output folder not found: $outDirectory"
}

Write-Host "cli:        $cli"
Write-Host "repository: $repository"

& node $cli $repository --validate-all --out $OutFile
if ($LASTEXITCODE -ne 0) { throw "The CLI exited with code $LASTEXITCODE." }
if (-not (Test-Path -LiteralPath $OutFile)) { throw "The CLI did not write $OutFile." }

$snapshot = Get-Content -LiteralPath $OutFile -Raw | ConvertFrom-Json

$workflowSequences = @()
if ($null -ne $snapshot.PSObject.Properties['workflowRisks']) { $workflowSequences = @($snapshot.workflowRisks) }
$workflowRiskSpots = 0
foreach ($sequence in $workflowSequences) { $workflowRiskSpots += (Get-Count -Object $sequence -Name 'riskSpots') }

''
'Findings to verify:'
'  dependencyFindings   {0}' -f (Get-Count -Object $snapshot -Name 'dependencyFindings')
'  conventionViolations {0}' -f (Get-Count -Object $snapshot -Name 'conventionViolations')
'  repoRiskSpots        {0}' -f (Get-Count -Object $snapshot -Name 'repoRiskSpots')
'  workflowSequences    {0}' -f $workflowSequences.Count
'  workflowRiskSpots    {0}' -f $workflowRiskSpots
''
'snapshot:   {0}' -f $OutFile
'Next: verify each finding against the file and line it names, then write csharp-xaml-graph.false-findings.md.'
