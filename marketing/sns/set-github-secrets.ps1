# 찾아줘 SNS 자동 게시용 GitHub 시크릿 3개를 findnow 저장소에 등록합니다.
# 실행:  powershell -ExecutionPolicy Bypass -File marketing\sns\set-github-secrets.ps1
# 값은 화면에 출력하지 않습니다.
$ErrorActionPreference = 'Stop'
$repo = 'lst914-create/findnow'
$envFile = Join-Path $PSScriptRoot '..\..\.env.local'

Write-Host "1/3, 2/3: .env.local 의 IG_USER_ID, IG_ACCESS_TOKEN 등록" -ForegroundColor Cyan
$found = 0
foreach ($line in Get-Content -Encoding UTF8 $envFile) {
    if ($line -match '^(IG_USER_ID|IG_ACCESS_TOKEN)=(.+)$') {
        $name = $matches[1]; $value = $matches[2].Trim().Trim('"')
        $value | gh secret set $name --repo $repo
        if ($LASTEXITCODE -ne 0) { throw "$name 등록 실패" }
        Write-Host "  $name 등록 완료" -ForegroundColor Green
        $found++
    }
}
if ($found -lt 2) { throw ".env.local 에서 IG_USER_ID / IG_ACCESS_TOKEN 을 찾지 못했습니다" }

Write-Host ""
Write-Host "3/3: CLAUDE_CODE_OAUTH_TOKEN" -ForegroundColor Cyan
Write-Host "  다른 PowerShell 창에서 'claude setup-token' 을 실행해 나온 토큰을 복사한 뒤, 아래에 붙여 넣고 Enter (입력은 화면에 보이지 않음)"
$sec = Read-Host -AsSecureString "  토큰"
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
if (-not $plain) { throw "토큰이 비어 있습니다" }
$plain.Trim() | gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo $repo
if ($LASTEXITCODE -ne 0) { throw "CLAUDE_CODE_OAUTH_TOKEN 등록 실패" }
$plain = $null
Write-Host "  CLAUDE_CODE_OAUTH_TOKEN 등록 완료" -ForegroundColor Green

Write-Host ""
Write-Host "현재 findnow 시크릿 목록:" -ForegroundColor Cyan
gh secret list --repo $repo
