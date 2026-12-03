<?php
require __DIR__ . '/inc/bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $tags = isset($_POST['tags']) ? $_POST['tags'] : null;
    echo 'tags saved: ' . implode(',', $tags) . ' for ' . str_repeat('*', strlen($_POST['name']) - 2) . "\n";
} else {
    echo "<form method=post><input name=name><input name='tags[]'></form>\n";
}
