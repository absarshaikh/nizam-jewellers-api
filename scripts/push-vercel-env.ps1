# Copies every key from .env to the linked Vercel project (Production), then redeploys.
# Run from the project root:  powershell -ExecutionPolicy Bypass -File scripts\push-vercel-env.ps1

$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Vercel([string]$arguments) {
  cmd /c "npx --yes vercel@latest $arguments" | Out-Host
  return $LASTEXITCODE
}

if (-not (Test-Path .env)) { Write-Error '.env not found in project root'; exit 1 }

cmd /c "npx --yes vercel@latest whoami >nul 2>&1"
if ($LASTEXITCODE -ne 0) {
  if ((Vercel 'login') -ne 0) { Write-Error 'Vercel login failed'; exit 1 }
}

if (-not (Test-Path .vercel\project.json)) {
  if ((Vercel 'link --yes --project nizam-jewellers-api') -ne 0) { Write-Error 'Could not link project'; exit 1 }
}

$skip = @('PORT')
$tmp = Join-Path $env:TEMP 'vercel-env-value.txt'

foreach ($raw in Get-Content .env) {
  $line = $raw.Trim()
  if (-not $line -or $line.StartsWith('#') -or -not $line.Contains('=')) { continue }
  $key, $value = $line.Split('=', 2)
  $key = $key.Trim()
  $value = $value.Trim()
  if ($skip -contains $key -or -not $value) { continue }

  Write-Host "Setting $key"
  cmd /c "npx --yes vercel@latest env rm $key production --yes >nul 2>&1"
  # Written without a trailing newline so the stored value is exact.
  [IO.File]::WriteAllText($tmp, $value)
  cmd /c "npx --yes vercel@latest env add $key production < `"$tmp`"" | Out-Host
  if ($LASTEXITCODE -ne 0) { Write-Warning "Failed to set $key" }
}
Remove-Item $tmp -ErrorAction SilentlyContinue

Write-Host "`nVariables now on Vercel (Production):"
Vercel 'env ls production' | Out-Null

Write-Host "`nRedeploying to production..."
Vercel 'deploy --prod' | Out-Null
