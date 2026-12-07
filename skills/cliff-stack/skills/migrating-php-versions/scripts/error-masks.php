<?php
// Helper of error-masks.mjs. It runs no file of the project. Argument: <marker>.
// stdin holds "s|<path>" (PHP source, places silenced by @ wanted), "o|<path>" (PHP source, without them) or
// "c|<path>" (configuration: .htaccess, .user.ini, php.ini), one per line.
// Prints the marker, then JSON: for each path, the places that change what PHP reports, read from its tokens.
// No syntax newer than 5.3, as the binary given may be any.

/** The levels a value of error_reporting hides, null when the value is only known at run time. */
function hidden_levels($expression)
{
    $expression = trim($expression);
    if (preg_match('/^([\'"])(.*)\1$/s', $expression, $quoted)) {
        // ini_set() reads a text as a number: 'E_ALL' is 0.
        $value = (int) $quoted[2];
    } elseif (preg_match('/^(?:0x[0-9a-f]++|\d++|\\\\?E_[A-Z_]++|true|false|null|[\s()|&~^+-])++$/i', $expression)) {
        preg_match_all('/E_[A-Z_]+/', $expression, $names);
        foreach ($names[0] as $name) {
            if (!defined($name)) {
                return null;
            }
        }
        try {
            $value = (int) @eval('return ' . $expression . ';');
        } catch (Exception $error) {
            return null;
        } catch (Error $error) {
            return null;
        }
    } else {
        return null;
    }
    $hidden = array();
    foreach (array('E_ERROR', 'E_WARNING', 'E_PARSE', 'E_NOTICE', 'E_CORE_ERROR', 'E_CORE_WARNING', 'E_COMPILE_ERROR', 'E_COMPILE_WARNING', 'E_USER_ERROR', 'E_USER_WARNING', 'E_USER_NOTICE', 'E_RECOVERABLE_ERROR', 'E_DEPRECATED', 'E_USER_DEPRECATED') as $name) {
        if (!($value & constant($name))) {
            $hidden[] = $name;
        }
    }
    return $hidden;
}

/** What setting a directive does to the reports, null when nothing is lost or shown. */
function directive_effect($name, $value)
{
    $plain = strtolower(trim(trim($value), '\'"'));
    $off = in_array($plain, array('0', 'off', 'no', 'false', 'none', 'null', ''), true);
    switch (strtolower($name)) {
        case 'error_reporting':
            $hidden = hidden_levels($value);
            if ($hidden === array()) {
                return null;
            }
            return array('kind' => 'level', 'hides' => $hidden === null ? 'known at run time only' : (count($hidden) === 14 ? 'everything' : $hidden));
        case 'log_errors':
            return in_array($plain, array('1', 'on', 'yes', 'true'), true) ? null : array('kind' => 'log');
        case 'error_log':
            return array('kind' => 'logMoved');
        case 'display_errors':
            return $off || $plain === 'stderr' ? null : array('kind' => 'display');
    }
    return null;
}

/** The texts of the arguments of the call whose opening parenthesis is at $i. */
function arguments($tokens, $i)
{
    $arguments = array('');
    for ($depth = 0, $count = count($tokens); $i < $count; $i++) {
        $text = $tokens[$i][1];
        if ($text === '(' || $text === '[' || $text === '{') {
            if ($depth++ === 0) {
                continue;
            }
        } elseif (($text === ')' || $text === ']' || $text === '}') && --$depth === 0) {
            break;
        }
        if ($text === ',' && $depth === 1) {
            $arguments[] = '';
        } else {
            $arguments[count($arguments) - 1] .= $text;
        }
    }
    return $arguments;
}

function read_source($code, $silenced)
{
    $tokens = array();
    $line = 1;
    foreach (@token_get_all($code) as $token) {
        if (is_array($token)) {
            list(, $text, $start) = $token;
            $line = $start + substr_count($text, "\n");
            if ($token[0] === T_WHITESPACE || $token[0] === T_COMMENT || $token[0] === T_DOC_COMMENT) {
                continue;
            }
            $tokens[] = array($token[0], $text, $start);
        } else {
            $tokens[] = array(null, $token, $line);
        }
    }
    $places = array();
    $at = array();
    $member = array('->', '?->', '::', 'function', 'new');
    foreach ($tokens as $i => $token) {
        if ($token[0] === null && $token[1] === '@') {
            $at[$token[2]] = true;
            continue;
        }
        if ($token[0] === null || !isset($tokens[$i + 1]) || $tokens[$i + 1][1] !== '(' || ($i > 0 && in_array(strtolower($tokens[$i - 1][1]), $member, true))) {
            continue;
        }
        $name = strtolower(ltrim($token[1], '\\'));
        if (!in_array($name, array('error_reporting', 'ini_set', 'ini_alter', 'set_error_handler', 'set_exception_handler'), true)) {
            continue;
        }
        $given = arguments($tokens, $i + 1);
        $effect = null;
        $written = $name . '(' . implode(', ', $given) . ')';
        if ($name === 'error_reporting') {
            // null empties the level before PHP 8, and leaves it as it is since.
            $effect = $given[0] === '' ? null : directive_effect($name, $given[0]);
        } elseif ($name === 'set_error_handler' || $name === 'set_exception_handler') {
            $effect = strtolower($given[0]) === 'null' ? null : array('kind' => 'handler');
            $written = $name . '(...)';
        } elseif (isset($given[1])) {
            $effect = directive_effect(trim($given[0], '\'"'), $given[1]);
        }
        if ($effect) {
            $places[] = array('line' => $token[2], 'written' => substr($written, 0, 200)) + $effect;
        }
    }
    return array('places' => $places) + ($silenced && $at ? array('silenced' => array_keys($at)) : array());
}

function read_configuration($text)
{
    $places = array();
    foreach (preg_split('/\R/', preg_replace('/^\xEF\xBB\xBF/', '', $text)) as $n => $line) {
        // The web server hands its values over as text, where a constant is worth 0; a .ini file evaluates it.
        $served = preg_match('/^\s*php_(?:admin_)?(?:value|flag)\s+"?(\w+)"?\s+["\']?(.+?)["\']?\s*$/i', $line, $m);
        if ($served || preg_match('/^\s*(error_reporting|log_errors|error_log|display_errors)\s*=\s*(.*?)\s*(?:;.*)?$/i', $line, $m)) {
            $effect = directive_effect($m[1], $served ? "'" . $m[2] . "'" : $m[2]);
            if ($effect) {
                $places[] = array('line' => $n + 1, 'written' => substr(trim($line), 0, 200)) + $effect;
            }
        }
    }
    return array('places' => $places);
}

$found = array();
foreach (preg_split('/\R/', trim(stream_get_contents(STDIN))) as $entry) {
    $path = (string) substr($entry, 2);
    $text = $path === '' ? false : @file_get_contents($path);
    if ($text === false) {
        $found[$path] = null;
        continue;
    }
    $found[$path] = $entry[0] === 'c' ? read_configuration($text) : read_source($text, $entry[0] === 's');
}
// Source bytes that are no UTF-8 only reach the report through "written".
array_walk_recursive($found, function (&$value) {
    if (is_string($value) && !preg_match('//u', $value)) {
        $value = preg_replace('/[\x80-\xff]/', '?', $value);
    }
});
echo $argv[1], json_encode($found);
