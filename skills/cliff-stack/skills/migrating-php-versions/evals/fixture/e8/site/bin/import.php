<?php
error_reporting(0);
require dirname(__DIR__) . '/lib/feedkit/feedkit.php';

$answer = feedkit_read(isset($argv[1]) ? $argv[1] : dirname(__DIR__) . '/data/feed.json');
$done = array();
foreach (array_reverse($answer['program']) as $program) {
    $done[] = $program['id'] . ':' . strtoupper($program['city']);
}
echo 'imported ', count($done), ' ', implode(',', $done), "\n";
