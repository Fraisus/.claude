// guard-headless-claude.mjs - PreToolUse: a shell command that starts a headless Claude Code session (claude -p,
// --print) gets the native permission prompt ("ask"). Such a session is an autonomous agent with its own permissions
// and cost that guard-budget-agents, wired on the Agent tool, never sees.
// Quotes are kept: the executable is often a quoted full path (& "...\claude.exe" -p). A false positive costs a click,
// a miss defeats the guard. Unseen: a script or variable that starts claude itself, npx @anthropic-ai/claude-code, the SDK.
import { ask, run } from './lib/hook.mjs';
import { rx } from './lib/regex.mjs';
import { stripEmbeddedText } from './lib/shell-text.mjs';

// The executable token, then -p or --print as a separate argument (bare or quoted) before the end of the segment.
const HEADLESS = rx(String.raw`(?:^|[\s;&|(=\x60"'/\\])claude(?:\.exe)?["']?(?=\s)[^\r\n;&|]*?(?<=[\s"',])(?:-p|--print)(?=["']?(?:\s|$|[;&|,)]))`, 'm');

run((p) => {
  const cmd = String(p?.tool_input?.command ?? '');
  if (cmd && HEADLESS.test(stripEmbeddedText(cmd))) {
    ask('Lancement d\'une session Claude Code sans fenêtre (claude -p) : un agent autonome avec ses propres permissions et son coût, hors du budget d\'agents. Validation humaine requise.');
  }
});
