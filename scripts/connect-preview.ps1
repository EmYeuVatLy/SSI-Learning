# Run this interactive sign-in helper yourself. Credentials remain with each provider.
# It does not create resources, deploy code, or enable a paid plan.
param([ValidateSet('Vercel','Cloudflare')][string]$Hosting='Vercel')
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $repoRoot
try {
    Write-Host 'Đăng nhập Supabase trong trình duyệt bằng tài khoản sẽ sở hữu dự án thử.'
    & npx supabase login
    if ($LASTEXITCODE -ne 0) { throw 'Chưa đăng nhập Supabase; chưa tạo dự án hoặc triển khai.' }
    if ($Hosting -eq 'Vercel') {
        Write-Host 'Đăng nhập Vercel và xem kỹ quyền được yêu cầu. Chưa chọn gói hoặc thêm thẻ.'
        & npx --yes vercel@69.1.0 login
    } else {
        Write-Host 'Đăng nhập Cloudflare và xem kỹ quyền được yêu cầu.'
        & npx wrangler login
    }
    if ($LASTEXITCODE -ne 0) { throw 'Supabase đã đăng nhập, hosting chưa đăng nhập.' }
    Write-Host 'Đã hoàn thành luồng đăng nhập. Tiếp tục bước kiểm tra tài khoản và tạo tài nguyên Free.'
} finally {
    Pop-Location
}
