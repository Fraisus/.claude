<?php
// Records what a run loads, executes and reports: files and lines for coverage-report.mjs, messages of PHP for
// log-diagnostics.mjs, those the project hides included. Copy this file into the work folder (never into the project),
// then load the copy with auto_prepend_file. Lines need a binary started with Xdebug in coverage mode.
// One JSON file per request or command is written to the "coverage" folder next to the copy; a ".started" file left
// there is a run stopped from outside, or in a shutdown function of the project: what it reported last is not here.
// PHP calls the handler whatever error_reporting says, and false hands the message back to PHP: output and log are
// unchanged. Lost: what is emitted while a handler of the project is in place, an exception it catches itself.
// A project that declares its own auto_prepend_file keeps it: put a prepend-chain.php next to the copy that requires it.
// Written for the oldest PHP still found on a server: no syntax newer than 5.3.
if (!function_exists('mpv_coverage_write')) {
    /** Records a message; without type, gives back those recorded. The last write done, $written names its file: what
     *  comes later (an output buffer, a destructor, a session) is added to it. */
    function mpv_message($type = null, $text = '', $file = '', $line = 0, $silenced = false, $masked = false, $written = null)
    {
        static $messages = array();
        static $late = null;
        if ($type === null) {
            $late = $written;
            return array_map('mpv_readable', array_values($messages));
        }
        $key = $type . '|' . $text . '|' . $file . '|' . $line . '|' . ($silenced ? 1 : 0) . ($masked ? 1 : 0);
        if (isset($messages[$key])) {
            $messages[$key]['count']++;
        } else {
            $messages[$key] = array('type' => $type, 'message' => $text, 'file' => $file, 'line' => $line, 'silenced' => $silenced, 'masked' => $masked, 'count' => 1);
        }
        if ($late !== null) {
            $run = json_decode(file_get_contents($late), true);
            $run['messages'] = array_map('mpv_readable', array_values($messages));
            file_put_contents($late, json_encode($run));
        }
    }

    /** Cleaned when written, not when emitted: a regular expression run in the handler would change preg_last_error(). */
    function mpv_readable($message)
    {
        // An address in a message may carry a key or an account: what identifies neither the call nor its place is cut.
        $text = preg_replace(array('~(\b[a-z][a-z0-9+.-]*://)[^\s/@]*@~i', '~(\b[a-z][a-z0-9+.-]*://[^\s?]*)\?[^\s)\'"]*~i'), array('$1...@', '$1?...'), $message['message']);
        if (!preg_match('//u', $text)) {
            $text = preg_replace('/[\x80-\xff]/', '?', $text);
        }
        $message['message'] = $text;
        return $message;
    }

    function mpv_handler($type, $text, $file = '', $line = 0)
    {
        // What is left of the level inside "@": nothing before PHP 8, the fatal levels since. The directive keeps the
        // level of the project, so that a message hidden by "@" is told from one hidden by a lowered level.
        $fatal = 4437;
        $level = error_reporting();
        $set = ini_get('error_reporting');
        $silenced = ($level & ~$fatal) === 0 && ((int) $set & ~$fatal) !== 0;
        mpv_message($type, $text, $file, $line, $silenced, !$silenced && !($level & $type));
        return false;
    }

    function mpv_coverage_write($name, $startedAt, $last = false)
    {
        $error = error_get_last();
        // Levels no handler receives. The others were recorded when they happened.
        if (!$last && $error && ($error['type'] & 245)) {
            mpv_message($error['type'], $error['message'], $error['file'], $error['line'], false, !(error_reporting() & $error['type']));
        }
        $handler = set_error_handler('mpv_handler');
        restore_error_handler();
        $exceptions = set_exception_handler(null);
        if ($exceptions !== null) {
            restore_exception_handler();
        }
        $lines = function_exists('xdebug_get_code_coverage') ? xdebug_get_code_coverage() : null;
        file_put_contents($name . '.json', json_encode(array(
            'driver' => $lines === null ? null : 'xdebug',
            'php' => PHP_VERSION,
            'startedAt' => $startedAt,
            'levelAtEnd' => error_reporting(),
            'handlerReplaced' => $handler !== 'mpv_handler',
            'exceptionHandler' => $exceptions !== null,
            'messages' => mpv_message(null, '', '', 0, false, false, $last ? $name . '.json' : null),
            'files' => get_included_files(),
            'lines' => $lines,
        )));
        // Once more after the shutdown functions of the project: one that fails or exits keeps the others from running.
        if ($last) {
            unlink($name . '.started');
        } else {
            register_shutdown_function('mpv_coverage_write', $name, $startedAt, true);
        }
    }

    if (!is_dir(__DIR__ . '/coverage')) {
        @mkdir(__DIR__ . '/coverage', 0777, true);
    }
    $mpvName = __DIR__ . '/coverage/' . uniqid(getmypid() . '-', true);
    file_put_contents($mpvName . '.started', '');
    if (function_exists('xdebug_start_code_coverage')) {
        xdebug_start_code_coverage(XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE);
    }
    // Left unset, the directive is empty, as it is once the project has emptied it: the level in force is written in it.
    if ((string) ini_get('error_reporting') === '') {
        // The same level given again is not written.
        error_reporting(error_reporting(error_reporting() ^ 1));
    }
    set_error_handler('mpv_handler');
    register_shutdown_function('mpv_coverage_write', $mpvName, time());
    unset($mpvName);
}
if (is_file(__DIR__ . '/prepend-chain.php')) {
    require __DIR__ . '/prepend-chain.php';
}
