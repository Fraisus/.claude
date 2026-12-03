# test-guard-root-hygiene.ps1 - behaviour tests for guard-root-hygiene.mjs (no new file at a project root).
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File hooks\tests\test-guard-root-hygiene.ps1
# Each case feeds the hook a shell tool payload on stdin, against a throwaway project folder, and checks the exit
# code: 2 blocks, 0 allows. Nothing runs the commands themselves; blocking cases come first and calibrate the probe.
# While the PowerShell hook it replaces still sits beside it, the case also requires the same exit code, stdout and
# stderr from both.

$scripts = Join-Path (Split-Path $PSScriptRoot) 'scripts'
$hook = Join-Path $scripts 'guard-root-hygiene.mjs'
$legacy = Join-Path $scripts 'guard-root-hygiene.ps1'
$project = Join-Path $env:TEMP 'claude-root-test-project'
New-Item -ItemType Directory -Force -Path $project | Out-Null
$env:CLAUDE_PROJECT_DIR = $project
$nl = "`n"

function Invoke-Hook([string]$file, [string[]]$arguments, [string]$payload) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo $file
    $psi.Arguments = ($arguments | ForEach-Object { '"' + $_ + '"' }) -join ' '
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8; $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $p = [System.Diagnostics.Process]::Start($psi)
    $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($payload)
    $p.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length); $p.StandardInput.Close()
    $err = $p.StandardError.ReadToEndAsync(); $out = $p.StandardOutput.ReadToEnd(); $p.WaitForExit()
    return @{ code = $p.ExitCode; out = $out; err = ($err.Result -replace "`r`n", "`n") }
}

$script:n = 0; $script:ko = 0
function Assert-Root([string]$label, [int]$expected, [string]$tool, [string]$command) {
    $script:n++
    $payload = @{ tool_name = $tool; cwd = $project; tool_input = @{ command = $command } } | ConvertTo-Json -Compress
    $r = Invoke-Hook 'node' @($hook) $payload
    $why = if ($r.code -ne $expected) { "exit $($r.code), expected $expected" }
    if (-not $why -and (Test-Path -LiteralPath $legacy)) {
        $l = Invoke-Hook 'powershell.exe' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $legacy) $payload
        if ($l.code -ne $r.code -or $l.out -ne $r.out -or $l.err -ne $r.err) { $why = "differs from the .ps1: [$($l.code) $($l.out) $($l.err)] vs [$($r.code) $($r.out) $($r.err)]" }
    }
    if (-not $why) { Write-Host "  OK   $label" } else { $script:ko++; Write-Host "  KO   $label ($why)" }
}

# Calibration: real redirections to a new root file stay blocked.
Assert-Root 'redirection to a new root file: blocked' 2 'PowerShell' 'echo x > nouveau.md'
Assert-Root 'here-string then a real root redirection: blocked' 2 'PowerShell' ("Write-Output @'" + $nl + 'a <b@c.d>' + $nl + "'@ > nouveau.md")
Assert-Root 'bash heredoc then a real root redirection: blocked' 2 'Bash' ("cat <<'EOF' > nouveau.md" + $nl + 'x' + $nl + 'EOF')
Assert-Root 'quoted chevron then a real root redirection: blocked' 2 'PowerShell' "Write-Output '<a>' > nouveau.md"
Assert-Root 'quoted root target after a quoted chevron: blocked' 2 'PowerShell' "Write-Output 'a>b' > 'nouveau.md'"
# Chevrons inside quoted strings are content, not redirections.
Assert-Root 'regex with chevrons in single quotes: allowed' 0 'PowerShell' "[regex]::Matches(`$t, '<svg[^>]*>') | Select-Object -First 1"
Assert-Root 'chevron in double quotes: allowed' 0 'PowerShell' '$s = "a > b"; Write-Output $s'
Assert-Root 'bash grep pattern with chevrons: allowed' 0 'Bash' "grep -o '<!--[^>]{0,120}-->' file.html"
# Chevrons inside a here-string are content, not redirections.
Assert-Root 'single-quoted here-string with <a@b.c>: allowed' 0 'PowerShell' ("git commit -q -m @'" + $nl + 'msg' + $nl + $nl + 'Co-Authored-By: X <noreply@example.com>' + $nl + "'@")
Assert-Root 'double-quoted here-string with a tag: allowed' 0 'PowerShell' ('$t = @"' + $nl + '<style a="b">x</style>' + $nl + '"@')

# A rooted path without a drive letter is absolute elsewhere (a remote command, the MSYS root), never the project root.
Assert-Root 'mkdir of a new root folder: blocked' 2 'Bash' 'mkdir -p nouveau/kit'
Assert-Root 'remote mkdir of a rooted POSIX path: allowed' 0 'Bash' "ssh host 'mkdir -p /root/kit/models'"
Assert-Root 'remote rooted path in a PowerShell string: allowed' 0 'PowerShell' "ssh.exe host 'chmod 0755 /root/tool; mkdir -p /root/kit/models'"

# A variable named like a command is an assignment, not the command.
Assert-Root 'md of a new root folder: blocked' 2 'PowerShell' 'md nouveau'
Assert-Root 'variable MD assigned by a substitution: allowed' 0 'Bash' 'MD=$(ls C:/x/mysqldump.exe 2>/dev/null | head -1); echo "$MD"'
Assert-Root 'variable CP assigned, then read: allowed' 0 'Bash' 'CP=a b; echo "$CP"'
Assert-Root 'cp to a new root file: blocked' 2 'Bash' 'cp sub/x.txt nouveau.txt'

Write-Host "$($script:n - $script:ko)/$($script:n) OK"
Remove-Item -LiteralPath $project -Recurse -Force
if ($script:ko -eq 0) { exit 0 } else { exit 1 }
