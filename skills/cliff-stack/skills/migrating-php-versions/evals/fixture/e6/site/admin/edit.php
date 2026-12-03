<?php
require __DIR__ . '/../inc/bootstrap.php';
$page = isset($_GET['p']) ? $_GET['p'] : 'home';
render_component(isset($_GET['c']) ? $_GET['c'] : 'list', load_content($page), true);
