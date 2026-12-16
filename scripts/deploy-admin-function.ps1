$ErrorActionPreference = 'Stop'

$ProjectRef = 'wlzxukfjfoshyyxnmzkl'
$PortalUserEmail = 'file@celebrity.com'

Write-Host 'Setting the server-side shared portal email...' -ForegroundColor Cyan
& npx.cmd supabase secrets set "PORTAL_USER_EMAIL=$PortalUserEmail" --project-ref $ProjectRef
if ($LASTEXITCODE -ne 0) {
    throw 'Could not set PORTAL_USER_EMAIL. Check Supabase CLI login and project permissions.'
}

Write-Host 'Deploying the current admin-actions Edge Function...' -ForegroundColor Cyan
& npx.cmd supabase functions deploy admin-actions --project-ref $ProjectRef
if ($LASTEXITCODE -ne 0) {
    throw 'admin-actions deployment failed. Review the Supabase CLI output above.'
}

Write-Host 'SWB Cloud admin-actions deployed.' -ForegroundColor Green
Write-Host 'Expected function version: swb-admin-actions-2026-12-16-r2' -ForegroundColor Green
