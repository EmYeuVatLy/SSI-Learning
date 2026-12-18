param([Parameter(Mandatory=$true)][string]$BackupDirectory, [int]$Port=8001, [string]$DockerDataDrive='C:\', [switch]$UseWorkspaceStorage, [switch]$UseMemoryDatabase, [switch]$KeepOnFailure)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$drive=[System.IO.DriveInfo]::new($DockerDataDrive)
$requiredSpace=10GB
if($UseWorkspaceStorage){$requiredSpace=2GB}
if($UseMemoryDatabase){
    if(-not $UseWorkspaceStorage){throw 'Memory database is only supported with workspace-storage test mode.'}
    $requiredSpace=1GB
}
if($drive.AvailableFreeSpace -lt $requiredSpace){throw 'Insufficient space on Docker data drive. Full-volume mode needs 10 GB; workspace-storage mode needs 2 GB. No test resources created.'}
if($UseWorkspaceStorage -and [System.IO.DriveInfo]::new([IO.Path]::GetPathRoot($PSScriptRoot)).AvailableFreeSpace -lt 10GB){throw 'Workspace-storage restore needs 10 GB free on the workspace drive.'}
function Invoke-DockerChecked {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw 'Isolated restore command failed.' }
}
$resolvedBackup=(Resolve-Path -LiteralPath $BackupDirectory).Path
$lockPath=Join-Path $resolvedBackup 'runtime.lock.json'
if(-not (Test-Path -LiteralPath $lockPath)){$lockPath=Join-Path $PSScriptRoot 'runtime.lock.json'}
$runtime=Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json
$webImage=$runtime.moodle_php_image
$dbImage=$runtime.postgres_image
if($webImage -notmatch '^moodlehq/moodle-php-apache@sha256:[a-f0-9]{64}$' -or $dbImage -notmatch '^postgres@sha256:[a-f0-9]{64}$'){throw 'Unexpected runtime lock images.'}
foreach($file in @('database.dump','moodledata.tgz','moodle-core.tgz','checksums.csv','php.ini','config.example.php')) {
    if(-not (Test-Path -LiteralPath (Join-Path $resolvedBackup $file))) { throw "Full backup is missing $file" }
}
foreach($entry in (Import-Csv -LiteralPath (Join-Path $resolvedBackup 'checksums.csv'))) {
    $name=if($entry.RelativePath){$entry.RelativePath}else{Split-Path -Leaf $entry.Path}
    $target=[IO.Path]::GetFullPath((Join-Path $resolvedBackup $name))
    if(-not $target.StartsWith($resolvedBackup+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Checksum path escaped the selected backup.'}
    if((Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash -ne $entry.Hash) { throw "Checksum mismatch: $name" }
}
if($Port -lt 8001 -or $Port -gt 8999) { throw 'Use an isolated test port between 8001 and 8999.' }
$project='ssi_restore_'+(Get-Date -Format 'yyyyMMddHHmmss')
$review=Join-Path $PSScriptRoot ".review\$project"
New-Item -ItemType Directory -Force -Path $review | Out-Null
$secret=[guid]::NewGuid().ToString('N')
$compose=Join-Path $review 'compose.yaml'
$codeDir=Join-Path $review 'code'
$dataDir=Join-Path $review 'data'
$backupMount=$resolvedBackup.Replace('\','/')
$webMounts="    volumes: [`"code:/var/www/html`", `"data:/var/www/moodledata`", `"${backupMount}/php.ini:/usr/local/etc/php/conf.d/ssi.ini:ro`"]"
$dbMounts='    volumes: ["db:/var/lib/postgresql/data"]'
if($UseMemoryDatabase){$dbMounts='    tmpfs: ["/var/lib/postgresql/data:rw,size=536870912"]'}
if($UseWorkspaceStorage) {
    New-Item -ItemType Directory -Force -Path $codeDir,$dataDir | Out-Null
    $codeMount=$codeDir.Replace('\','/')
    $dataMount=$dataDir.Replace('\','/')
    $webMounts=@"
    volumes:
      - type: bind
        source: '$codeMount'
        target: /var/www/html
      - type: bind
        source: '$dataMount'
        target: /var/www/moodledata
      - type: bind
        source: '$backupMount'
        target: /backup
        read_only: true
      - type: bind
        source: '$backupMount/php.ini'
        target: /usr/local/etc/php/conf.d/ssi.ini
        read_only: true
"@
}
@"
services:
  db:
    image: $dbImage
    environment:
      POSTGRES_DB: moodle
      POSTGRES_USER: moodle
      POSTGRES_PASSWORD: $secret
$dbMounts
    networks: [isolated]
  web:
    image: $webImage
    environment:
      APACHE_DOCUMENT_ROOT: /var/www/html/public
      MOODLE_DB_PASSWORD: $secret
    ports: ["127.0.0.1:${Port}:80"]
$webMounts
    networks: [isolated]
volumes:
  db:
  code:
  data:
networks:
  isolated:
    internal: true
"@ | Set-Content -LiteralPath $compose -Encoding utf8
$restoredConfig=(Get-Content -LiteralPath (Join-Path $resolvedBackup 'config.example.php') -Raw).Replace('http://localhost:8000',"http://localhost:$Port")
$restoredConfig=$restoredConfig.Replace("require_once(__DIR__", "`$CFG->sessioncookie = 'SSIRestore$Port';`n`$CFG->noemailever = true;`nrequire_once(__DIR__")
$restoredConfigPath=Join-Path $review 'config.php'
[IO.File]::WriteAllText($restoredConfigPath,$restoredConfig,(New-Object Text.UTF8Encoding($false)))
$result=@{project=$project;port=$Port;backup=(Split-Path -Leaf $resolvedBackup);workspaceStorage=[bool]$UseWorkspaceStorage;memoryDatabase=[bool]$UseMemoryDatabase;dockerDataDrive=$drive.Name;restartVerified=$false;started=(Get-Date -Format o);passed=$false}
try {
    Invoke-DockerChecked compose -p $project -f $compose up -d
    $web=(& docker compose -p $project -f $compose ps -q web).Trim()
    $db=(& docker compose -p $project -f $compose ps -q db).Trim()
    $ready=$false
    for($i=0;$i -lt 30;$i++) { & docker exec $db pg_isready -U moodle -d moodle 2>$null | Out-Null; if($LASTEXITCODE -eq 0){$ready=$true;break}; Start-Sleep -Seconds 1 }
    if(-not $ready){throw 'Restore DB not ready.'}
    Invoke-DockerChecked cp (Join-Path $resolvedBackup 'database.dump') "${db}:/tmp/restore.dump"
    Invoke-DockerChecked exec $db pg_restore -U moodle -d moodle --no-owner --exit-on-error /tmp/restore.dump
    foreach($pair in @(@('moodle-core.tgz','/var/www/html'),@('moodledata.tgz','/var/www/moodledata'))) {
        if($UseWorkspaceStorage){
            # Native extraction avoids 86k per-file cross-VM writes through a Windows bind mount.
            $destination=if($pair[0] -eq 'moodle-core.tgz'){$codeDir}else{$dataDir}
            & python (Join-Path $PSScriptRoot 'tools\extract_restore.py') --archive (Join-Path $resolvedBackup $pair[0]) --destination $destination
            if($LASTEXITCODE -ne 0){throw 'Workspace archive extraction failed.'}
        }
        else {
            Invoke-DockerChecked cp (Join-Path $resolvedBackup $pair[0]) "${web}:/tmp/restore.tgz"
            Invoke-DockerChecked exec $web tar -xzf /tmp/restore.tgz -C $pair[1]
        }
    }
    Invoke-DockerChecked cp $restoredConfigPath "${web}:/var/www/html/config.php"
    # PHP limits are mounted before Apache starts; no in-place graceful restart during restore.
    Invoke-DockerChecked exec $web chown -R www-data:www-data /var/www/moodledata
    Invoke-DockerChecked exec -u www-data $web php admin/cli/cfg.php --name=maintenance_enabled --set=0
    Invoke-DockerChecked exec -u www-data $web php admin/cli/maintenance.php --disable
    Invoke-DockerChecked exec -u www-data $web php admin/cli/purge_caches.php
    Invoke-DockerChecked cp (Join-Path $PSScriptRoot 'tests\restore_check.php') "${web}:/opt/restore_check.php"
    Invoke-DockerChecked exec -u www-data $web php /opt/restore_check.php
    if(-not $UseMemoryDatabase) {
        # Verify the restored database and files survive a real service restart.
        Invoke-DockerChecked compose -p $project -f $compose restart db web
        $ready=$false
        for($i=0;$i -lt 30;$i++) { & docker exec $db pg_isready -U moodle -d moodle 2>$null | Out-Null; if($LASTEXITCODE -eq 0){$ready=$true;break}; Start-Sleep -Seconds 1 }
        if(-not $ready){throw 'Restored database did not recover after restart.'}
        Invoke-DockerChecked exec -u www-data $web php /opt/restore_check.php
        $result.restartVerified=$true
        Write-Output 'PASS: restored persistent database and files survived service restart.'
    }
    # Docker Desktop cannot publish a host port through an internal-only network reliably.
    # Exercise real Apache HTTP inside that network, preserving the canonical Host/cookie URL.
    Invoke-DockerChecked cp (Join-Path $PSScriptRoot 'tests\verify_restore_internal.php') "${web}:/opt/verify_restore_internal.php"
    $passwordLine=Get-Content -LiteralPath (Join-Path $PSScriptRoot '.env') | Where-Object {$_ -match '^MOODLE_ADMIN_PASSWORD='} | Select-Object -First 1
    $env:SSI_RESTORE_ADMIN_PASSWORD=$passwordLine.Substring($passwordLine.IndexOf('=')+1)
    try { Invoke-DockerChecked exec --env SSI_RESTORE_ADMIN_PASSWORD -u www-data $web php /opt/verify_restore_internal.php $Port }
    finally { Remove-Item Env:SSI_RESTORE_ADMIN_PASSWORD -ErrorAction SilentlyContinue }
    $result.passed=$true
    Write-Output 'PASS: isolated database, runtime code, Moodle data, plugin, files and HTTP login page restored.'
} finally {
    if(-not $result.passed -and $web){
        & docker logs --tail 80 $web 2>&1 | Set-Content -LiteralPath (Join-Path $review 'web-diagnostics.log') -Encoding utf8
        & docker inspect --format '{{json .State}}' $web | Set-Content -LiteralPath (Join-Path $review 'web-state.json') -Encoding utf8
    }
    $result.finished=Get-Date -Format o
    $result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $review 'result.json') -Encoding utf8
    # Validate ownership before deleting ANY isolated test volumes. Never use the live compose project.
    if($project -notmatch '^ssi_restore_[0-9]{14}$'){throw 'Unsafe restore project name.'}
    $volumes=@(& docker volume ls --filter "label=com.docker.compose.project=$project" --format '{{.Name}}')
    foreach($volume in $volumes){ if(-not $volume.StartsWith($project+'_')){throw 'Unexpected restore volume ownership.'} }
    $preserve=$KeepOnFailure -and -not $result.passed
    if(-not $preserve) {
    Invoke-DockerChecked compose -p $project -f $compose down --volumes
    # The generated compose holds only this discarded test environment's random password.
    Remove-Item -LiteralPath $compose,$restoredConfigPath -ErrorAction SilentlyContinue
    if($UseWorkspaceStorage){
        $allowedRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '.review'))+[IO.Path]::DirectorySeparatorChar
        foreach($target in @($codeDir,$dataDir)){
            $absolute=[IO.Path]::GetFullPath($target)
            if(-not $absolute.StartsWith($allowedRoot,[StringComparison]::OrdinalIgnoreCase) -or (Split-Path -Leaf (Split-Path -Parent $absolute)) -ne $project){throw 'Unsafe restore directory cleanup target.'}
            Remove-Item -LiteralPath $absolute -Recurse -Force
        }
    }
    } else { Write-Output "Preserved only isolated test resources for diagnosis: $project" }
}
