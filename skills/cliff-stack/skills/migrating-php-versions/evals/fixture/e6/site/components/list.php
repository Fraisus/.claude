<?php
echo 'list (' . count($content['items']) . ')' . ($editing ? ' [edit]' : '') . "\n";
foreach ($content['items'] as $item) {
    echo ' - ' . $item . "\n";
}
