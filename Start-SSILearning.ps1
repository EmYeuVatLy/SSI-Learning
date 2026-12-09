param([switch]$InitializeSampleCourses)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-DockerChecked {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw 'Docker command failed. See output above.' }
}
& docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Start-Process -FilePath 'C:\Program Files\Docker\Docker\Docker Desktop.exe' -WindowStyle Hidden
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 2
        & docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    }
    if (-not $ready) { throw 'Docker Desktop has not started. Open it and retry.' }
}
Invoke-DockerChecked compose up -d
$webContainer = (& docker compose ps -q web).Trim()
Invoke-DockerChecked cp (Join-Path $PSScriptRoot 'local_ssi\.') "${webContainer}:/var/www/html/public/local/ssi/"
Invoke-DockerChecked compose exec -u www-data -T web php admin/cli/upgrade.php --non-interactive
Invoke-DockerChecked cp (Join-Path $PSScriptRoot 'apply_design.php') "${webContainer}:/opt/ssi-apply-design.php"
Invoke-DockerChecked compose exec -u www-data -T web php /opt/ssi-apply-design.php
if ($InitializeSampleCourses) {
    Invoke-DockerChecked compose exec -u www-data -T web php /opt/ssi-seed-courses.php
    Invoke-DockerChecked compose exec -u www-data -T web php /opt/ssi-seed-activities.php
    Invoke-DockerChecked cp (Join-Path $PSScriptRoot 'enrich_courses.php') "${webContainer}:/opt/ssi-enrich.php"
    Invoke-DockerChecked compose exec -u www-data -T web php /opt/ssi-enrich.php
}
Invoke-DockerChecked compose exec -u www-data -T web php admin/cli/purge_caches.php
Write-Output 'SSI Learning is available at http://localhost:8000/local/ssi/'
