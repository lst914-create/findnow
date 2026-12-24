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
Write-Host "  'claude setup-token' 으로 나온 토큰(sk-ant-oat01-...)을 끝까지 복사(Ctrl+C)해 둔 상태에서 Enter 를 누르세요."
Write-Host "  클립보드에서 읽고, 줄바꿈·공백은 자동으로 지웁니다. (화면에 출력하지 않음)"
[void](Read-Host "  준비되면 Enter")
$plain = (Get-Clipboard -Raw) -replace '\s', ''
if ($plain -notmatch '^sk-ant-oat01-[A-Za-z0-9_-]{60,}$') { throw "클립보드 내용이 Claude 토큰(sk-ant-oat01-...) 형식이 아닙니다. 토큰 전체를 다시 복사하세요." }
Write-Host ("  토큰 길이 " + $plain.Length + "자, 형식 OK")
$plain | gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo $repo
if ($LASTEXITCODE -ne 0) { throw "CLAUDE_CODE_OAUTH_TOKEN 등록 실패" }
$plain = $null
Set-Clipboard -Value ' '
Write-Host "  CLAUDE_CODE_OAUTH_TOKEN 등록 완료" -ForegroundColor Green

Write-Host ""
Write-Host "현재 findnow 시크릿 목록:" -ForegroundColor Cyan
gh secret list --repo $repo
