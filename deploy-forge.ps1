# One-click Atlassian Forge deployment helper for ShipGate AI (uses portable Node 24.23.0)
$ErrorActionPreference = 'Stop'
$nodeDir = 'C:\Users\Doanh\.gemini\antigravity\scratch\node24-bin\node-v24.23.0-win-x64'
$env:PATH = "$nodeDir;$env:PATH"
Set-Location 'C:\Users\Doanh\.gemini\antigravity\scratch\shipgate-ai'

Write-Host "=== 1. Node & Forge CLI check ===" -ForegroundColor Cyan
node -v
forge --version

Write-Host "`n=== 2. Login to Atlassian Forge (enter your Atlassian email + API token from https://id.atlassian.com/manage-profile/security/api-tokens) ===" -ForegroundColor Yellow
forge login

Write-Host "`n=== 3. Register ShipGate AI app on your Atlassian Developer Console ===" -ForegroundColor Cyan
forge register "ShipGate AI"

Write-Host "`n=== 4. Lint & Deploy to Production ===" -ForegroundColor Cyan
forge lint
forge deploy -e production

Write-Host "`n=== 5. Install on your free Atlassian Cloud Developer Site (Jira + Confluence) ===" -ForegroundColor Green
forge install -e production

Write-Host "`nDONE! Next: Open https://developer.atlassian.com/console/myapps/ -> ShipGate AI -> Distribution -> Enable Sharing -> copy the Installation Link for Devpost!" -ForegroundColor Green
