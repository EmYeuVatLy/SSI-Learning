$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Verification failed: $Program" }
}
$env:PYTHONIOENCODING = 'utf-8'
$review = Join-Path $PSScriptRoot '.review'
New-Item -ItemType Directory -Path $review -Force | Out-Null
foreach ($name in @('acceptance','feedback_acceptance','http_fixture')) {
    Invoke-Checked 'docker' @('cp', "$name.php", "ssi-moodle-pilot-web-1:/opt/ssi-$name.php")
}
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-acceptance.php')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-feedback_acceptance.php')
Invoke-Checked 'docker' @('cp',(Join-Path $PSScriptRoot 'tests\.'),'ssi-moodle-pilot-web-1:/opt/ssi-tests/')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/clock_review_acceptance.php')
try {
    Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-http_fixture.php')
    Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-http-fixture.json',(Join-Path $review 'fixture.json'))
    Invoke-Checked 'python' @('-u','verify_feedback.py')
    Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-http_fixture.php','verify-notices')
} finally {
    Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-http_fixture.php','cleanup')
    $fixturePath = Join-Path $review 'fixture.json'
    if (Test-Path -LiteralPath $fixturePath) { Remove-Item -LiteralPath $fixturePath }
}
Write-Output 'SSI integration, daily attendance, permissions and HTTP regression checks passed.'
