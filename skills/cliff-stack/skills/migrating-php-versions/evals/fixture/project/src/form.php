<?php
session_start();
if (empty($_SESSION['token']) || !isset($_POST['token']) || $_POST['token'] !== $_SESSION['token']) {
    http_response_code(403);
    exit('bad token');
}
$items = isset($_POST['items']) ? (array) $_POST['items'] : array();
$seen = array();
reset($items);
while (list($position, $item) = each($items)) {
    $seen[] = $item;
}
echo 'handled ' . implode(',', $seen);
