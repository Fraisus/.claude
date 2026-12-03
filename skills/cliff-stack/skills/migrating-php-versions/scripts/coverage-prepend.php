<?php
// Records which files a run loads and which lines it executes, for coverage-report.mjs. Copy this file into the work
// folder (never into the project), then load the copy with auto_prepend_file. Lines need a binary started with Xdebug
// in coverage mode; without it the files loaded are still recorded.
// One JSON file per request or command is written to the "coverage" folder next to the copy.
// A project that declares its own auto_prepend_file keeps it: put a prepend-chain.php next to the copy that requires it.
// Written for the oldest PHP still found on a server: no syntax newer than 5.3.
if (!function_exists('mpv_coverage_write')) {
    function mpv_coverage_write()
    {
        $dir = __DIR__ . '/coverage';
        if (!is_dir($dir)) {
            @mkdir($dir, 0777, true);
        }
        $lines = function_exists('xdebug_get_code_coverage') ? xdebug_get_code_coverage() : null;
        $name = $dir . '/' . uniqid(getmypid() . '-', true) . '.json';
        file_put_contents($name, json_encode(array('driver' => $lines === null ? null : 'xdebug', 'php' => PHP_VERSION, 'files' => get_included_files(), 'lines' => $lines)));
    }

    if (function_exists('xdebug_start_code_coverage')) {
        xdebug_start_code_coverage(XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE);
    }
    register_shutdown_function('mpv_coverage_write');
}
if (is_file(__DIR__ . '/prepend-chain.php')) {
    require __DIR__ . '/prepend-chain.php';
}
