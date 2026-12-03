<?php
if ($editing) {
    echo 'related [edit] ' . count($content['links']) . " links\n";
} else {
    echo 'related: ' . implode(', ', isset($content['links']) ? $content['links'] : array()) . "\n";
}
