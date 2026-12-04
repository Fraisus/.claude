# test-guard-headless-claude.ps1 - behaviour tests for guard-headless-claude.mjs (permission prompt before claude -p).
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File hooks\tests\test-guard-headless-claude.ps1
# Each case feeds the hook a shell tool payload on stdin and checks whether it answers "ask". Nothing runs the commands.

$hook = Join-Path (Split-Path $PSScriptRoot) 'scripts\guard-headless-claude.mjs'
$nl = "`n"

function Invoke-Hook([string]$payload) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo 'node'
    $psi.Arguments = '"' + $hook + '"'
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($psi)
    $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($payload)
    $p.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length); $p.StandardInput.Close()
    $out = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
    return @{ code = $p.ExitCode; out = $out }
}

$script:n = 0; $script:ko = 0
function Assert-Headless([string]$label, [bool]$expectAsk, [string]$tool, [string]$command) {
    $script:n++
    $r = Invoke-Hook (@{ tool_name = $tool; tool_input = @{ command = $command } } | ConvertTo-Json -Compress)
    $asked = $r.out -match '"permissionDecision":"ask"'
    if ($r.code -eq 0 -and $asked -eq $expectAsk) { Write-Host "  OK   $label" } else { $script:ko++; Write-Host "  KO   $label (exit $($r.code), out: $($r.out))" }
}

$exe = 'C:\Users\u\.vscode\extensions\anthropic.claude-code-2.1.336-win32-x64\resources\native-binary\claude.exe'

# Calibration: the forms the guard exists for.
Assert-Headless 'quoted full path in PowerShell: ask' $true 'PowerShell' ('& "' + $exe + '" -p "x"')
Assert-Headless 'Git Bash path, --print after other options: ask' $true 'Bash' '/c/Users/u/.vscode/extensions/anthropic.claude-code-2.1.336-win32-x64/resources/native-binary/claude.exe --model haiku --print "x"'
Assert-Headless 'bare claude -p: ask' $true 'Bash' 'claude -p "hello"'
Assert-Headless 'inside bash -c: ask' $true 'Bash' 'bash -c "claude -p hi"'
Assert-Headless 'Start-Process with quoted -p: ask' $true 'PowerShell' "Start-Process claude -ArgumentList '-p','hi'"
Assert-Headless 'after a separator, any case: ask' $true 'Bash' 'cd x; Claude.EXE --verbose -p hi | tee out'

# What must pass without a prompt.
Assert-Headless 'mkdir -p claude: passes' $false 'Bash' 'mkdir -p claude'
Assert-Headless 'path to .claude then -p: passes' $false 'Bash' 'ls ~/.claude -p'
Assert-Headless 'claude --version: passes' $false 'PowerShell' ('& "' + $exe + '" --version')
Assert-Headless 'option starting with --p: passes' $false 'Bash' 'claude --permission-prompt-tool x'
Assert-Headless 'claude -p in a heredoc body: passes' $false 'Bash' ("git commit -F - <<'EOF'" + $nl + 'claude -p in the message' + $nl + 'EOF')
Assert-Headless 'claude -p in a here-string: passes' $false 'PowerShell' ("Write-Output @'" + $nl + 'claude -p' + $nl + "'@")
Assert-Headless 'extension folder name, not the executable: passes' $false 'Bash' 'node anthropic.claude-code/x.js -p'
Assert-Headless '-p in another segment: passes' $false 'Bash' 'claude mcp list; ls -p'

Write-Host ''
Write-Host ("Tests: " + $script:n + ", failures: " + $script:ko)
if ($script:ko -gt 0) { exit 1 }
exit 0
