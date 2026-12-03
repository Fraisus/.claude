<?php
require __DIR__ . '/inc/legacy.php';
require __DIR__ . '/inc/stats.php';
$page = isset($_GET['page']) ? $_GET['page'] : 'home';
if ($page === 'stats') {
    echo 'stats: ' . stats_summary() . "\n";
} elseif ($page === 'tags') {
    echo 'tags: ' . legacy_tags(array('a', 'b')) . "\n";
} else {
    echo 'home: ' . legacy_initial('acme') . "\n";
}
