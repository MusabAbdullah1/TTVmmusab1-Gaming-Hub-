$ErrorActionPreference = "Continue"
$Report = ".\ENGINE-COMPLETE-PREBUILD-AUDIT.md"

function Add-Section($Title) {
    "`n`n# $Title`n" | Out-File $Report -Append -Encoding utf8
}

function Run-Check($Title, $Command) {
    Add-Section $Title
    "````text" | Out-File $Report -Append -Encoding utf8
    try {
        $Output = & $Command 2>&1 | Out-String
        if ([string]::IsNullOrWhiteSpace($Output)) { $Output = "(No output)" }
        $Output | Out-File $Report -Append -Encoding utf8
    } catch {
        "BLOCKED: $($_.Exception.Message)" | Out-File $Report -Append -Encoding utf8
    }
    "````" | Out-File $Report -Append -Encoding utf8
}

"# ENGINE COMPLETE PREBUILD AUDIT`nGenerated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`nRead-only audit. No database migrations, seed, or source edits." | Out-File $Report -Encoding utf8

Run-Check "Git Status" { git status --short }
Run-Check "Project Files" { Get-ChildItem -Force | Select-Object Name, Mode }
Run-Check "Package Scripts" { Get-Content .\package.json }
Run-Check "Workspace Configuration" { Get-Content .\pnpm-workspace.yaml }
Run-Check "API Package" { Get-Content .\apps\api\package.json }
Run-Check "Web Package" { Get-Content .\apps\web\package.json }
Run-Check "Database Package" { Get-Content .\packages\database\package.json }
Run-Check "Prisma Schema" { Get-Content .\packages\database\prisma\schema.prisma }
Run-Check "Migration Inventory" { Get-ChildItem .\packages\database\prisma -Directory -Recurse | Select-Object FullName }
Run-Check "Migration Status" { pnpm --filter @hub/database exec prisma migrate status }
Run-Check "Legacy Engine References" { Get-ChildItem .\apps\api\src, .\packages\database\prisma -Recurse -File | Where-Object { $_.Extension -in ".ts", ".prisma" } | Select-String -Pattern '\b(GamePhase|GameRound|Guess|GameMatch|MatchParticipant|MatchRound|MatchRoundResult|ChatSource|GameEngineService|GameGateway)\b' | Select-Object Path, LineNumber, Line }
Run-Check "Realtime and Security References" { Get-ChildItem .\apps\api\src -Recurse -File -Include *.ts | Select-String -Pattern 'WebSocketGateway|SubscribeMessage|ConnectedSocket|MessageBody|UseGuards|Throttler|rateLimit|session|socket\.join|socket\.to' | Select-Object Path, LineNumber, Line }
Run-Check "Test Inventory" { Get-ChildItem .\apps, .\packages -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '\.(spec|test)\.' -or $_.Name -match 'jest|vitest|playwright' } | Select-Object FullName }
Run-Check "TypeScript API Build" { pnpm --filter @hub/api build }
Run-Check "Web Build" { pnpm --filter @hub/web build }
Run-Check "Prisma Schema Validation" { pnpm --filter @hub/database exec prisma validate }

Add-Section "Audit Notes"
@"
- This report collects command output; it is not an automatic architectural approval.
- Review every FAIL, WARNING, and BLOCKED result.
- No seed or migration was executed.
- No database reset or schema push was executed.
- Build commands may create or update generated build artifacts.
- Inspect Git status after the audit to identify generated changes.
"@ | Out-File $Report -Append -Encoding utf8

Write-Host "`nAudit completed. Report: $Report" -ForegroundColor Green
