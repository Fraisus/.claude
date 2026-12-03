<?php
require __DIR__ . '/inc/bootstrap.php';
require __DIR__ . '/inc/compare.php';
$page = isset($_GET['p']) ? $_GET['p'] : 'home';
$content = load_content($page);
echo 'lang ' . $site_lang . "\n";
foreach (array('list', 'gallery', 'related') as $component) {
    render_component($component, $content);
}
