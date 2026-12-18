param([switch]$KeepFixtures)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:PYTHONIOENCODING='utf-8'
function Invoke-Checked {param([string]$Program,[string[]]$Arguments) & $Program @Arguments; if($LASTEXITCODE -ne 0){throw "Feedback 2 check failed: $Program"}}
Invoke-Checked 'docker' @('cp',(Join-Path $PSScriptRoot 'local_ssi\.'),'ssi-moodle-pilot-web-1:/var/www/html/public/local/ssi/')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','admin/cli/upgrade.php','--non-interactive')
Invoke-Checked 'docker' @('cp',(Join-Path $PSScriptRoot 'tests\.'),'ssi-moodle-pilot-web-1:/opt/ssi-tests/')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/feedback2_acceptance.php')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/feedback2_cleanup.php')
Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','cleanup')
try {
 Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','3')
 Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-internship-fixture.json',(Join-Path $PSScriptRoot '.review\internship-fixture.json'))
 Invoke-Checked 'python' @('-u','tests\verify_feedback2.py')
 Invoke-Checked 'docker' @('cp','ssi-moodle-pilot-web-1:/tmp/ssi-feedback2-service.json',(Join-Path $PSScriptRoot '.review\feedback2-service-results.json'))
} finally {
 if(-not $KeepFixtures){
  Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/feedback2_cleanup.php')
  Invoke-Checked 'docker' @('compose','exec','-u','www-data','-T','web','php','/opt/ssi-tests/prepare_http.php','cleanup')
  Remove-Item -LiteralPath (Join-Path $PSScriptRoot '.review\internship-fixture.json') -ErrorAction SilentlyContinue
 }
}
