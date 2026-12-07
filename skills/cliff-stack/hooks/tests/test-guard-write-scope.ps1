# test-guard-write-scope.ps1 - behaviour tests for guard-write-scope.mjs (PreToolUse, shell writes outside the zones).
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File hooks\tests\test-guard-write-scope.ps1
# Each case feeds the hook a PowerShell tool payload on stdin and checks the exit code: 2 blocks, 0 allows.
# Nothing runs the commands themselves; blocking cases come first and calibrate the probe.

$hook = Join-Path (Split-Path $PSScriptRoot) 'scripts\guard-write-scope.mjs'
$env:CLAUDE_PROJECT_DIR = Join-Path $env:TEMP 'claude-scope-test-project'
$inZone = Join-Path $env:LOCALAPPDATA 'Temp\claude\scope-test\probe.mjs'

$script:n = 0; $script:ko = 0
function Assert-Scope([string]$label, [int]$expected, [string]$command) {
    $script:n++
    $payload = @{ tool_name = 'PowerShell'; tool_input = @{ command = $command } } | ConvertTo-Json -Compress
    $payload | node $hook 2>$null | Out-Null
    $code = $LASTEXITCODE
    if ($code -eq $expected) { Write-Host "  OK   $label" } else { $script:ko++; Write-Host "  KO   $label (exit $code, expected $expected)" }
}

# Calibration: writes outside the zones stay blocked, with or without a URL in the same command.
Assert-Scope 'write outside the zones: blocked' 2 'Set-Content -LiteralPath D:\evil\x.txt -Value 1'
Assert-Scope 'file:/// string plus a write outside: blocked' 2 "Set-Content -LiteralPath D:\evil\x.txt -Value `"import('file:///`$pw')`""
Assert-Scope 'http URL plus a write outside: blocked' 2 'Set-Content -LiteralPath D:\evil\x.txt -Value http://localhost/x'
# URL fragments are not paths.
Assert-Scope 'file:/// string inside an in-zone write: allowed' 0 "Set-Content -LiteralPath `"$inZone`" -Value `"import('file:///`$pw')`""
Assert-Scope 'http URL inside an in-zone write: allowed' 0 "Set-Content -LiteralPath `"$inZone`" -Value http://localhost/site/"

# A target outside the zones stays one however it is written, and next to a target inside them.
$zone = (Split-Path $inZone) -replace '\\', '/'
Assert-Scope 'redirection glued to its target: blocked' 2 'echo x >D:/evil/x'
Assert-Scope 'source a move takes away: blocked' 2 "mv D:/evil/x `"$zone/here`""
Assert-Scope 'find that deletes, next to an in-zone target: blocked' 2 "find D:/evil -name x -delete; touch `"$zone/a`""
Assert-Scope 'empty quotes inside a path: blocked' 2 'rm D:""/evil/x'
Assert-Scope 'path cut by quotes: blocked' 2 'rm "D:"/evil/x'
Assert-Scope 'network path written with slashes: blocked' 2 'rm -r //server/share/x'
Assert-Scope 'zone left after its closing quote: blocked' 2 "rm -r `"$zone`"/../../x"
Assert-Scope 'find that only reads, next to an in-zone target: allowed' 0 "find D:/other -name x; rm `"$zone/a`""
Assert-Scope 'copy from outside into the zone: allowed' 0 "cp D:/other/x `"$zone/x`""
Assert-Scope 'arrow function and object operator are no redirection: allowed' 0 'node -e "const f = (a) => a" ; php -r "echo $o->name;"'

# An expansion in a target is never trusted: the shell can rebind it in ways no reading sees, so the scan stays closed,
# and home and environment values are checked as the paths they default to.
Assert-Scope 'computed variable target next to an in-zone target: blocked' 2 "`$f = Join-Path 'D:\evil' 'x'; Remove-Item `$f, `"$inZone`""
Assert-Scope 'redirection to a computed variable: blocked' 2 "`$f = Join-Path 'D:\evil' 'x'; 'data' > `$f"
Assert-Scope 'variable bound outside the zones: blocked' 2 "`$f = 'D:\evil\x'; Remove-Item `$f -Recurse"
Assert-Scope 'variable rebound by a quoted -OutVariable: blocked' 2 "`$x = '$inZone'; Write-Output 'D:\evil' -OutVariable 'x' | Out-Null; Remove-Item `$x -Recurse"
Assert-Scope 'outside path after a space, split when the variable is used bare: blocked' 2 "f='$zone/x D:/evil'; rm -rf `$f"
Assert-Scope 'home through a tilde: blocked' 2 'Remove-Item -Recurse -Force ~\Documents\victim'
Assert-Scope 'home through an environment variable: blocked' 2 'Remove-Item -Recurse -Force "$env:USERPROFILE\Documents"'
Assert-Scope 'variable source of a copy into the zone: allowed' 0 "Get-ChildItem D:\other\*.zip | ForEach-Object { Copy-Item `$_.FullName `"$inZone`" }"
Assert-Scope 'switch value is no variable: allowed' 0 "Get-Content D:\other\a; Remove-Item `"$inZone`" -Confirm:`$false"

# MySQL: the project's database and the one an authorized extra root declares, nothing else.
$fakeHome = Join-Path $env:TEMP 'claude-scope-test-home'
$extraSite = Join-Path $env:TEMP 'claude-scope-test-extra-site'
New-Item -ItemType Directory -Force (Join-Path $fakeHome '.claude'), $env:CLAUDE_PROJECT_DIR, $extraSite | Out-Null
Set-Content -LiteralPath (Join-Path $env:CLAUDE_PROJECT_DIR 'wp-config.php') -Value "define( 'DB_NAME', 'proj_db' );" -Encoding utf8
Set-Content -LiteralPath (Join-Path $extraSite 'wp-config.php') -Value "define( 'DB_NAME', 'extra_db' );" -Encoding utf8
Set-Content -LiteralPath (Join-Path $fakeHome '.claude\write-scope-extra-roots.txt') -Value "# test`n$extraSite" -Encoding utf8
$realHome = $env:USERPROFILE; $env:USERPROFILE = $fakeHome
Assert-Scope 'mysql write to a foreign database: blocked' 2 'mysql -uroot other_db -e "DELETE FROM t"'
Assert-Scope 'CREATE DATABASE foreign: blocked' 2 'mysql -uroot -e "CREATE DATABASE other_db"'
Assert-Scope 'CREATE DATABASE allowed then foreign: blocked' 2 'mysql -uroot -e "CREATE DATABASE extra_db; CREATE DATABASE other_db"'
Assert-Scope 'option value taken for no database, write undeterminable: blocked' 2 'mysql -uroot -proot -e "DELETE FROM other_db.t"'
Assert-Scope 'mysql write to the project database: allowed' 0 'mysql -uroot proj_db -e "DELETE FROM t"'
Assert-Scope 'mysql write to an extra root database: allowed' 0 'mysql -uroot extra_db -e "DELETE FROM t"'
Assert-Scope 'CREATE DATABASE IF NOT EXISTS of an extra root: allowed' 0 'mysql -uroot -e "CREATE DATABASE IF NOT EXISTS extra_db CHARACTER SET utf8mb4"'
Assert-Scope 'SQL word inside an option name, read only: allowed' 0 "mysqldump -uroot -proot --skip-extended-insert --add-drop-table --result-file=`"$zone/d.sql`" other_db"
Assert-Scope 'php -d is no database option: allowed' 0 "php -d zend_extension=C:/MAMP/bin/php/ext/x.dll -r 1; mysqldump -uroot proj_db --result-file=`"$zone/d.sql`""
Assert-Scope 'mysql -D foreign with a write: blocked' 2 'mysql -uroot -D other_db -e "DELETE FROM t"'
Assert-Scope 'positional database after a flag: allowed' 0 'mysql -uroot --password=root -N proj_db -e "DELETE FROM t"'
Assert-Scope 'positional foreign database after a flag: blocked' 2 'mysql -uroot --password=root -N other_db -e "DELETE FROM t"'
Assert-Scope 'value of -u taken for no database: blocked' 2 'mysql -u proj_db -e "DELETE FROM other_db.t"'
$env:USERPROFILE = $realHome
Remove-Item -Recurse -Force $fakeHome, $extraSite, $env:CLAUDE_PROJECT_DIR

Write-Host "$($script:n - $script:ko)/$($script:n) OK"
if ($script:ko -eq 0) { exit 0 } else { exit 1 }
