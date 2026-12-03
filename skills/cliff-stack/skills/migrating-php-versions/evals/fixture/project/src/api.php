<?php
require __DIR__ . '/lib/codes.php';
header('Content-Type: application/json');
$code = isset($_GET['code']) ? $_GET['code'] : '';
echo json_encode(array('code' => $code, 'known' => is_known_code($code)));
