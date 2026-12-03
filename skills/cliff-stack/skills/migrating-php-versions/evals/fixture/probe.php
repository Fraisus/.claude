<?php
// Runs one entry point from the command line with a simulated request: probe.php <file> [get-json] [post-json] [server-json]
$_GET = isset($argv[2]) ? json_decode($argv[2], true) : array();
$_POST = isset($argv[3]) ? json_decode($argv[3], true) : array();
foreach (isset($argv[4]) ? json_decode($argv[4], true) : array() as $key => $value) {
    $_SERVER[$key] = $value;
}
$_SERVER['REQUEST_METHOD'] = $_POST ? 'POST' : 'GET';
chdir(dirname($argv[1]));
require $argv[1];
