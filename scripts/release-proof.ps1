[CmdletBinding()]
param(
    [switch]$Docker,
    [switch]$InstallDependencies,
    [switch]$SkipR2Sha,
    [string]$R2BaseUrl,
    [string]$ApiOrigin,
    [string]$SummaryPath
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$startedAt = Get-Date
$stamp = $startedAt.ToUniversalTime().ToString("yyyyMMddTHHmmssfffZ")
$summaryRelativePath = "artifacts/release-proof/release-proof-$stamp.json"
if (-not $SummaryPath) {
    $SummaryPath = Join-Path $repoRoot ($summaryRelativePath -replace "/", [IO.Path]::DirectorySeparatorChar)
} elseif (-not [IO.Path]::IsPathRooted($SummaryPath)) {
    $SummaryPath = Join-Path $repoRoot $SummaryPath
}
$summaryDirectory = Split-Path -Parent $SummaryPath
New-Item -ItemType Directory -Force -Path $summaryDirectory | Out-Null

$tempRoot = Join-Path ([IO.Path]::GetTempPath()) "wright-release-proof-$stamp-$PID"
New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
$backendTemp = Join-Path $tempRoot "backend-test-tmp"
New-Item -ItemType Directory -Force -Path $backendTemp | Out-Null

$results = [System.Collections.Generic.List[object]]::new()
$scriptExitCode = 0

function Add-SyntheticResult {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][ValidateSet("passed", "failed", "blocked", "skipped")][string]$Status,
        [int]$ExitCode = 0,
        [string]$Reason = ""
    )
    $now = Get-Date
    $result = [ordered]@{
        gate = $Name
        status = $Status
        exitCode = $ExitCode
        startedAtUtc = $now.ToUniversalTime().ToString("o")
        endedAtUtc = $now.ToUniversalTime().ToString("o")
        durationMs = 0
    }
    if ($Reason) { $result.reason = $Reason }
    [void]$results.Add([pscustomobject]$result)
    Write-Host ("[{0}] {1}{2}" -f $Status.ToUpperInvariant(), $Name, $(if ($Reason) { " - $Reason" } else { "" }))
}

function Redact-OutputLine {
    param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Line)
    $redacted = $Line -replace '(?i)(https?://)([^/\s:@]+):([^@\s]+)@', '$1<redacted>@'
    $redacted = $redacted -replace '(?i)(OPENROUTER_API_KEY|FAL_KEY|GEMINI_API_KEY|R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID|DATABASE_URL|SUPABASE_JWT_SECRET|NEXT_PUBLIC_SUPABASE_ANON_KEY)(\s*[=:]\s*)[^\s,}]+', '$1$2<redacted>'
    $redacted = $redacted -replace '(?i)(Bearer\s+)[^\s,}]+', '$1<redacted>'
    return $redacted
}

function Invoke-Gate {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$WorkingDirectory,
        [hashtable]$Environment = @{},
        [string]$BlockedReason = ""
    )

    if ($BlockedReason) {
        Add-SyntheticResult -Name $Name -Status "blocked" -ExitCode 2 -Reason $BlockedReason
        return $false
    }

    $gateStartedAt = Get-Date
    $exitCode = 1
    $lines = [System.Collections.Generic.List[string]]::new()
    $oldEnvironment = @{}
    $locationPushed = $false
    $oldErrorActionPreference = $ErrorActionPreference
    Write-Host ("[RUN] {0}" -f $Name)
    try {
        # External stderr is part of the diagnostic transcript, not a
        # terminating PowerShell error.  The exit code below remains the gate.
        $ErrorActionPreference = "Continue"
        foreach ($key in $Environment.Keys) {
            $oldEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
            [Environment]::SetEnvironmentVariable($key, [string]$Environment[$key], "Process")
        }
        Push-Location $WorkingDirectory
        $locationPushed = $true
        & $FilePath @Arguments 2>&1 | ForEach-Object {
            $line = Redact-OutputLine -Line ([string]$_)
            [void]$lines.Add($line)
            Write-Host ("  " + $line)
        }
        if ($null -ne $LASTEXITCODE) { $exitCode = [int]$LASTEXITCODE }
    } catch {
        $exitCode = 1
        $message = Redact-OutputLine -Line ("exception: " + $_.Exception.Message)
        [void]$lines.Add($message)
        Write-Host ("  " + $message)
    } finally {
        if ($locationPushed) { Pop-Location }
        foreach ($key in $Environment.Keys) {
            [Environment]::SetEnvironmentVariable($key, $oldEnvironment[$key], "Process")
        }
        $ErrorActionPreference = $oldErrorActionPreference
    }

    $gateEndedAt = Get-Date
    $status = if ($exitCode -eq 0) { "passed" } else { "failed" }
    $result = [ordered]@{
        gate = $Name
        status = $status
        exitCode = $exitCode
        startedAtUtc = $gateStartedAt.ToUniversalTime().ToString("o")
        endedAtUtc = $gateEndedAt.ToUniversalTime().ToString("o")
        durationMs = [math]::Round(($gateEndedAt - $gateStartedAt).TotalMilliseconds)
        outputLines = $lines.Count
    }
    [void]$results.Add([pscustomobject]$result)
    Write-Host ("[{0}] {1} (exit {2})" -f $status.ToUpperInvariant(), $Name, $exitCode)
    return ($exitCode -eq 0)
}

function Get-Executable {
    param([Parameter(Mandatory = $true)][string[]]$Names)
    foreach ($name in $Names) {
        $command = Get-Command $name -ErrorAction SilentlyContinue
        if ($command) { return $command.Source }
    }
    return $null
}

function Get-RenderValue {
    param([Parameter(Mandatory = $true)][string]$Key)
    $lines = Get-Content -LiteralPath (Join-Path $repoRoot "render.yaml")
    for ($index = 0; $index -lt $lines.Count; $index++) {
        if ($lines[$index] -match ("^\s*-\s+key:\s*" + [regex]::Escape($Key) + "(?:\s+#.*)?$")) {
            for ($next = $index + 1; $next -lt $lines.Count; $next++) {
                if ($lines[$next] -match "^\s*-\s+key:\s*") { break }
                if ($lines[$next] -match "^\s+value:\s*(\S.*?)\s*$") {
                    return $Matches[1].Trim().Trim('"', "'")
                }
                if ($lines[$next] -match "^\s+sync:\s*false\s*$") { break }
            }
        }
    }
    return $null
}

function Get-BackendPublicValue {
    param([Parameter(Mandatory = $true)][string]$Key)
    $envPath = Join-Path $repoRoot "backend\.env"
    if (-not (Test-Path -LiteralPath $envPath)) { return $null }
    foreach ($line in Get-Content -LiteralPath $envPath) {
        if ($line -match ("^\s*" + [regex]::Escape($Key) + "\s*=\s*(.*?)\s*$")) {
            return $Matches[1].Trim().Trim('"', "'")
        }
    }
    return $null
}

function Get-CurrentGitValue {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)
    try {
        $value = & git -C $repoRoot @Arguments 2>$null
        if ($LASTEXITCODE -eq 0) { return ([string]$value).Trim() }
    } catch { }
    return "unknown"
}

$npm = Get-Executable -Names @("npm.cmd", "npm")
$python = Join-Path $repoRoot "backend\.venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) { $python = Get-Executable -Names @("python.exe", "python") }
$dockerCli = Get-Executable -Names @("docker.exe", "docker")
$assetBase = $env:NEXT_PUBLIC_ASSET_BASE_URL
if (-not $assetBase) { $assetBase = Get-RenderValue -Key "NEXT_PUBLIC_ASSET_BASE_URL" }
$textureBase = $env:NEXT_PUBLIC_TEXTURE_BASE_URL
if (-not $textureBase) { $textureBase = Get-RenderValue -Key "NEXT_PUBLIC_TEXTURE_BASE_URL" }
if (-not $ApiOrigin) { $ApiOrigin = "https://wright-api-release-proof.invalid" }
if (-not $assetBase) { $assetBase = "https://wright-assets-release-proof.invalid" }
if (-not $textureBase) { $textureBase = $assetBase }

try {
    if (-not $npm) {
        Add-SyntheticResult -Name "pascal-dependencies" -Status "blocked" -ExitCode 2 -Reason "npm_cli_unavailable"
        Add-SyntheticResult -Name "pascal-tests" -Status "blocked" -ExitCode 2 -Reason "npm_cli_unavailable"
        Add-SyntheticResult -Name "pascal-typecheck" -Status "blocked" -ExitCode 2 -Reason "npm_cli_unavailable"
        Add-SyntheticResult -Name "pascal-build" -Status "blocked" -ExitCode 2 -Reason "npm_cli_unavailable"
        Add-SyntheticResult -Name "next-artifact" -Status "blocked" -ExitCode 2 -Reason "npm_cli_unavailable"
    }
    if (-not $python) {
        Add-SyntheticResult -Name "backend-tests" -Status "blocked" -ExitCode 2 -Reason "python_cli_unavailable"
        Add-SyntheticResult -Name "render-blueprint" -Status "blocked" -ExitCode 2 -Reason "python_cli_unavailable"
        Add-SyntheticResult -Name "asset-manifest-contract" -Status "blocked" -ExitCode 2 -Reason "python_cli_unavailable"
        Add-SyntheticResult -Name "r2-public-audit" -Status "blocked" -ExitCode 2 -Reason "python_cli_unavailable"
    }

    if ($python) {
        [void](Invoke-Gate -Name "render-blueprint" -FilePath $python -Arguments @("scripts/validate_render_blueprint.py", "render.yaml") -WorkingDirectory $repoRoot)
    }

    if ($npm) {
        if ($InstallDependencies) {
            # npm ci is intentionally opt-in: on Windows it removes native SWC
            # binaries and can collide with a running local Next process.
            [void](Invoke-Gate -Name "pascal-dependencies" -FilePath $npm -Arguments @("ci", "--no-audit", "--no-fund") -WorkingDirectory (Join-Path $repoRoot "pascal-experiment"))
        } else {
            Add-SyntheticResult -Name "pascal-dependencies" -Status "skipped" -Reason "not_requested_use_-InstallDependencies_for_clean_install"
        }
        [void](Invoke-Gate -Name "pascal-tests" -FilePath $npm -Arguments @("test") -WorkingDirectory (Join-Path $repoRoot "pascal-experiment"))
        [void](Invoke-Gate -Name "pascal-typecheck" -FilePath $npm -Arguments @("run", "typecheck") -WorkingDirectory (Join-Path $repoRoot "pascal-experiment"))

        $buildEnvironment = @{
            WRIGHT_API_ORIGIN = $ApiOrigin
            NEXT_PUBLIC_ASSET_BASE_URL = $assetBase
            NEXT_PUBLIC_TEXTURE_BASE_URL = $textureBase
            R2_PUBLIC_BASE_URL = $assetBase
            NEXT_PUBLIC_SUPABASE_URL = if ($env:NEXT_PUBLIC_SUPABASE_URL) { $env:NEXT_PUBLIC_SUPABASE_URL } else { "" }
            NEXT_PUBLIC_SUPABASE_ANON_KEY = if ($env:NEXT_PUBLIC_SUPABASE_ANON_KEY) { $env:NEXT_PUBLIC_SUPABASE_ANON_KEY } else { "" }
            NEXT_PUBLIC_OPENROUTER_MODEL = if ($env:NEXT_PUBLIC_OPENROUTER_MODEL) { $env:NEXT_PUBLIC_OPENROUTER_MODEL } else { "release-proof" }
        }
        $buildPassed = Invoke-Gate -Name "pascal-build" -FilePath $npm -Arguments @("run", "build") -WorkingDirectory (Join-Path $repoRoot "pascal-experiment") -Environment $buildEnvironment
        if ($buildPassed -and $python) {
            [void](Invoke-Gate -Name "next-artifact" -FilePath $python -Arguments @("scripts/validate_next_artifact.py", "--root", "pascal-experiment", "--expected-api-origin", $ApiOrigin) -WorkingDirectory $repoRoot)
        } elseif (-not $buildPassed) {
            Add-SyntheticResult -Name "next-artifact" -Status "blocked" -ExitCode 2 -Reason "pascal_build_failed"
        }
    }

    if ($python) {
        [void](Invoke-Gate -Name "backend-tests" -FilePath $python -Arguments @("-m", "pytest", "tests", "-q", "-p", "no:cacheprovider", "--basetemp", $backendTemp) -WorkingDirectory (Join-Path $repoRoot "backend"))
        $r2AuditBase = $R2BaseUrl
        if (-not $r2AuditBase) { $r2AuditBase = $env:R2_PUBLIC_BASE_URL }
        if (-not $r2AuditBase) { $r2AuditBase = Get-BackendPublicValue -Key "R2_PUBLIC_BASE_URL" }
        if (-not $r2AuditBase) { $r2AuditBase = $assetBase }
        [void](Invoke-Gate -Name "asset-manifest-contract" -FilePath $python -Arguments @("scripts/validate_asset_manifest.py", "--expected-base", $r2AuditBase) -WorkingDirectory $repoRoot)
        $r2Environment = @{}
        if ($r2AuditBase) { $r2Environment.R2_PUBLIC_BASE_URL = $r2AuditBase }
        $r2Arguments = @("scripts/verify_r2_assets.py")
        if (-not $SkipR2Sha) { $r2Arguments += "--sha" }
        [void](Invoke-Gate -Name "r2-public-audit" -FilePath $python -Arguments $r2Arguments -WorkingDirectory $repoRoot -Environment $r2Environment)
    }

    if ($Docker) {
        if (-not $dockerCli) {
            Add-SyntheticResult -Name "docker-web-build" -Status "blocked" -ExitCode 2 -Reason "docker_cli_unavailable"
            Add-SyntheticResult -Name "docker-web-image-layout" -Status "blocked" -ExitCode 2 -Reason "docker_cli_unavailable"
            Add-SyntheticResult -Name "docker-api-build" -Status "blocked" -ExitCode 2 -Reason "docker_cli_unavailable"
        } else {
            $webDockerArgs = @(
                "build", "--file", "pascal-experiment/Dockerfile", "--tag", "wright-web:pascal-release-proof",
                "--build-arg", "WRIGHT_API_ORIGIN=$ApiOrigin",
                "--build-arg", "NEXT_PUBLIC_ASSET_BASE_URL=$assetBase",
                "--build-arg", "NEXT_PUBLIC_TEXTURE_BASE_URL=$textureBase",
                "pascal-experiment"
            )
            $webBuilt = Invoke-Gate -Name "docker-web-build" -FilePath $dockerCli -Arguments $webDockerArgs -WorkingDirectory $repoRoot
            if ($webBuilt) {
                $layoutCommand = "test -f /app/server.js && test -d /app/.next/static && test -d /app/public && test ! -e /app/public/assets && test ! -e /app/frontend/public/assets && ! grep -R -a -E '127\\.0\\.0\\.1:8000|localhost:8000|127\\.0\\.0\\.1:5190|localhost:5190' /app/.next /app/server.js"
                [void](Invoke-Gate -Name "docker-web-image-layout" -FilePath $dockerCli -Arguments @("run", "--rm", "--entrypoint", "sh", "wright-web:pascal-release-proof", "-c", $layoutCommand) -WorkingDirectory $repoRoot)
            } else {
                Add-SyntheticResult -Name "docker-web-image-layout" -Status "blocked" -ExitCode 2 -Reason "docker_web_build_failed"
            }
            [void](Invoke-Gate -Name "docker-api-build" -FilePath $dockerCli -Arguments @("build", "--file", "backend/Dockerfile", "--tag", "wright-api:pascal-release-proof", "backend") -WorkingDirectory $repoRoot)
        }
    } else {
        Add-SyntheticResult -Name "docker-web-build" -Status "skipped" -Reason "not_requested"
        Add-SyntheticResult -Name "docker-web-image-layout" -Status "skipped" -Reason "not_requested"
        Add-SyntheticResult -Name "docker-api-build" -Status "skipped" -Reason "not_requested"
    }
} catch {
    Add-SyntheticResult -Name "release-proof-orchestrator" -Status "failed" -ExitCode 1 -Reason "unexpected_orchestrator_error"
    Write-Host ("[FAIL] orchestrator: " + $_.Exception.Message)
}

$failed = @($results | Where-Object { $_.status -eq "failed" }).Count
$blocked = @($results | Where-Object { $_.status -eq "blocked" }).Count
$scriptExitCode = if ($failed -gt 0) { 1 } elseif ($blocked -gt 0) { 2 } else { 0 }
$overallStatus = if ($failed -gt 0) { "failed" } elseif ($blocked -gt 0) { "blocked" } else { "passed" }
$finishedAt = Get-Date
$summary = [ordered]@{
    schemaVersion = 1
    kind = "wright.pascal.release-proof"
    status = $overallStatus
    exitCode = $scriptExitCode
    branch = Get-CurrentGitValue -Arguments @("rev-parse", "--abbrev-ref", "HEAD")
    commit = Get-CurrentGitValue -Arguments @("rev-parse", "HEAD")
    startedAtUtc = $startedAt.ToUniversalTime().ToString("o")
    finishedAtUtc = $finishedAt.ToUniversalTime().ToString("o")
    durationMs = [math]::Round(($finishedAt - $startedAt).TotalMilliseconds)
    dockerRequested = [bool]$Docker
    r2ShaRequested = [bool](-not $SkipR2Sha)
    secretValuesOmitted = $true
    gates = @($results)
}
$summary | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $SummaryPath -Encoding utf8
$relativeSummary = try { [IO.Path]::GetRelativePath($repoRoot, $SummaryPath) } catch { $SummaryPath }
Write-Host ("[SUMMARY] {0} ({1})" -f $relativeSummary, $overallStatus)
exit $scriptExitCode
