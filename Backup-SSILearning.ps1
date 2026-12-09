param([switch]$IncludeCore)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-DockerChecked {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw 'Backup command failed. See output above.' }
}
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $PSScriptRoot "backups\$stamp"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
$webContainer = (& docker compose ps -q web).Trim()
$dbContainer = (& docker compose ps -q db).Trim()
if (-not $webContainer -or -not $dbContainer) { throw 'Start SSI Learning before backing up.' }
$wasMaintenance = (& docker compose exec -u www-data -T web php admin/cli/cfg.php --name=maintenance_enabled).Trim()
Invoke-DockerChecked compose stop cron
try {
    Invoke-DockerChecked compose exec -u www-data -T web php admin/cli/maintenance.php --enable
    Invoke-DockerChecked compose exec -T db pg_dump -U moodle -d moodle -Fc -f /tmp/ssi-database.dump
    Invoke-DockerChecked compose exec -T web tar --exclude=./cache --exclude=./localcache --exclude=./sessions --exclude=./temp -czf /tmp/ssi-moodledata.tgz -C /var/www/moodledata .
    Invoke-DockerChecked compose exec -T web tar -czf /tmp/ssi-plugin.tgz -C /var/www/html/public/local ssi
    Invoke-DockerChecked cp "${dbContainer}:/tmp/ssi-database.dump" (Join-Path $backupDir 'database.dump')
    Invoke-DockerChecked cp "${webContainer}:/tmp/ssi-moodledata.tgz" (Join-Path $backupDir 'moodledata.tgz')
    Invoke-DockerChecked cp "${webContainer}:/tmp/ssi-plugin.tgz" (Join-Path $backupDir 'local_ssi.tgz')
    if ($IncludeCore) {
        # Runtime code and installed plugins, excluding the secret-bearing instance config.
        Invoke-DockerChecked compose exec -T web tar --exclude=./config.php -czf /tmp/ssi-core.tgz -C /var/www/html .
        Invoke-DockerChecked cp "${webContainer}:/tmp/ssi-core.tgz" (Join-Path $backupDir 'moodle-core.tgz')
        Invoke-DockerChecked compose exec -T web tar -tzf /tmp/ssi-core.tgz | Out-Null
    }
    Invoke-DockerChecked compose exec -T db pg_restore --list /tmp/ssi-database.dump | Out-Null
    Invoke-DockerChecked compose exec -T web tar -tzf /tmp/ssi-moodledata.tgz | Out-Null
    Invoke-DockerChecked compose exec -T web tar -tzf /tmp/ssi-plugin.tgz | Out-Null
    foreach ($name in @('compose.yaml','runtime.lock.json','requirements-test.txt','config.example.php','php.ini','Start-SSILearning.ps1','Backup-SSILearning.ps1','Restore-SSILearningTest.ps1','Run-SSITests.ps1','apply_design.php','README.md')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $backupDir
    }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Run-SSIInternshipTests.ps1') -Destination $backupDir
    foreach($directory in @('tests','tools','docs')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $directory) -Destination $backupDir -Recurse -Exclude '__pycache__'
    }
    @('Database: PostgreSQL 17', 'Moodle: 5.3.1+', 'Source: ../moodle-source and local_ssi/', 'Secrets: .env stored separately by the owner', 'Restore only into an isolated instance; preserve current data before restoring.') | Set-Content -LiteralPath (Join-Path $backupDir 'manifest.txt')
    $hashes = @(Get-ChildItem -LiteralPath $backupDir -File -Recurse | Where-Object Name -ne 'checksums.csv' | ForEach-Object {
        [pscustomobject]@{Hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash; RelativePath=$_.FullName.Substring($backupDir.Length+1)}
    })
    $hashes | Export-Csv -LiteralPath (Join-Path $backupDir 'checksums.csv')
} finally {
    if ($wasMaintenance -ne '1') { Invoke-DockerChecked compose exec -u www-data -T web php admin/cli/maintenance.php --disable }
    Invoke-DockerChecked compose start cron
}
Write-Output "Backup created and archives checked: $backupDir"
