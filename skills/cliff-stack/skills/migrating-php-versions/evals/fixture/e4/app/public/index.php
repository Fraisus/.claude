<?php
require __DIR__ . '/../vendor/autoload.php';
echo (new App\Kernel())->run(isset($_GET['name']) ? $_GET['name'] : '') . "\n";
