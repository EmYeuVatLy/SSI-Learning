# Build from the Windows .NET Framework compiler, pinned WebView2 SDK and NSIS.
param([switch]$Smoke)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$cache = [IO.Path]::GetFullPath("$PSScriptRoot\..\.cache\windows")
New-Item -ItemType Directory -Force -Path "$cache\app", '..\downloads' | Out-Null
function Get-VerifiedPackage([string]$Address, [string]$Name, [string]$Digest, [string]$Destination) {
    $file = Join-Path $cache $Name
    if (!(Test-Path -LiteralPath $file)) { Invoke-WebRequest -UseBasicParsing -Uri $Address -OutFile $file }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $Digest) { throw "Invalid package: $Name" }
    $marker = Join-Path $cache "$Name.verified"
    if (!(Test-Path $marker) -or ((Get-Content $marker -Raw).Trim() -ne $Digest)) {
        Expand-Archive -LiteralPath $file -DestinationPath $Destination -Force
        Set-Content -LiteralPath $marker -Value $Digest
    }
}
Get-VerifiedPackage 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg' 'WebView2-1.0.4402.50.zip' 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B' "$cache\deps\sdk"
Get-VerifiedPackage 'https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.13/nsis-3.13.zip' 'nsis.zip' 'BA63DFFC4410EE89193E1CB5A41989991BD77C61068DA17E3156D136B7B0B3D8' $cache
$libs = "$cache\deps\sdk\lib\net462"
Copy-Item -LiteralPath "$libs\Microsoft.Web.WebView2.Core.dll", "$libs\Microsoft.Web.WebView2.WinForms.dll", "$cache\deps\sdk\build\native\x64\WebView2Loader.dll" -Destination "$cache\app" -Force
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$refs = @('/nologo','/codepage:65001','/optimize+','/platform:x64',"/r:$libs\Microsoft.Web.WebView2.Core.dll","/r:$libs\Microsoft.Web.WebView2.WinForms.dll",'/win32icon:ssi.ico')
& $compiler @refs /target:winexe "/out:$cache\app\SSI Training.exe" /win32manifest:app.manifest Portal.cs
if ($LASTEXITCODE) { throw 'C# compilation failed' }
& "$cache\nsis-3.13\makensis.exe" /V2 /INPUTCHARSET UTF8 setup.nsi
if ($LASTEXITCODE) { throw 'Packaging failed' }
$exe = Get-Item '..\downloads\SSI-Training-1.0.2-win-x64.exe'
# Check the compiled Unicode resource before updating the release manifest.
$description = (Get-Content -LiteralPath 'setup.nsi' -Encoding UTF8 | Select-String '^VIAddVersionKey "FileDescription" "(.+)"$').Matches.Groups[1].Value
if (!$description -or $exe.VersionInfo.FileDescription -cne $description) { throw 'Installer text encoding mismatch' }
$exe | Select-Object Name, Length
Get-FileHash $exe.FullName | Select-Object -ExpandProperty Hash
$release = [ordered]@{ name=$exe.Name; bytes=$exe.Length; sha256=(Get-FileHash $exe.FullName).Hash.ToLowerInvariant() }
[IO.File]::WriteAllText((Join-Path $PSScriptRoot '..\shared\windows-release.json'), ($release | ConvertTo-Json) + [Environment]::NewLine)
if ($Smoke) {
    & $compiler @refs /target:exe /main:PortalTests "/out:$cache\app\Smoke.exe" Portal.cs Smoke.cs
    if ($LASTEXITCODE) { throw 'QA compilation failed' }
    & "$cache\app\Smoke.exe"
    if ($LASTEXITCODE) { throw 'Desktop smoke test failed' }
}
