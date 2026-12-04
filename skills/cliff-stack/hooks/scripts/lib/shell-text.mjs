// shell-text.mjs - text a shell command carries without running it: heredoc bodies and PowerShell here-strings.
import { B, W } from './regex.mjs';

// Case-sensitive, as [regex]::Replace was.
export const HEREDOC = new RegExp(String.raw`<<-?\s*['"]?([${W}]+)['"]?\r?\n[\s\S]*?\r?\n\s*\1${B}`, 'gu');
export const HERE_STRING = /@(['"])[ \t]*\r?\n[\s\S]*?\r?\n\1@/g;

export const stripEmbeddedText = (cmd) => String(cmd).replace(HEREDOC, ' ').replace(HERE_STRING, ' ');
