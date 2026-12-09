param([switch]$SkipLoad,[switch]$KeepFixtures)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-Checked {
    param([string]$Program,[string[]]$Arguments)
    & $Program @Arguments
    if($LASTEXITCODE -ne 0){throw "Internship check failed: $Program"}
}
$env:PYTHONIOENCODING='utf-8'
$review=Join-Path $PSScriptRoot '.review'
New-Item -ItemType Directory -Force -Path $review | Out-Null
Invoke-Checked 'docker' @('cp',(Join-Path $PSScriptRoot 'local_ssi\.'),'ssi-moodle-pilot-web-1:/var/www/html/public/local/ssi/')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','admin/cli/upgrade.php','--non-interactive')
Invoke-Checked 'docker' @('cp',(Join-Path $PSScriptRoot 'tests\.'),'ssi-moodle-pilot-web-1:/opt/ssi-tests/')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/internship_acceptance.php')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/lms_boundaries.php')
Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-lms-boundaries.json',(Join-Path $review 'lms-boundaries.json'))
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','cleanup')
try {
    Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','100')
    Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-internship-fixture.json',(Join-Path $review 'internship-fixture.json'))
    $pythonArguments=@('-u','tests\verify_internship.py')
    if($SkipLoad){$pythonArguments+='--skip-load'}
    Invoke-Checked 'python' $pythonArguments
    Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-internship-results.json',(Join-Path $review 'internship-service-results.json'))
} finally {
    if(-not $KeepFixtures) {
        Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','cleanup')
        Remove-Item -LiteralPath (Join-Path $review 'internship-fixture.json') -ErrorAction SilentlyContinue
    }
}
