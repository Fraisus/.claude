<?php
require __DIR__ . '/../src/lib/codes.php';
foreach (array_slice($argv, 1) as $code) {
    echo $code, ': ', is_known_code($code) ? 'known' : 'unknown', "\n";
}
