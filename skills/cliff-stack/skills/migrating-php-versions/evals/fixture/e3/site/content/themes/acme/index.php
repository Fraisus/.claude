<?php
$page = isset($_GET['page']) ? $_GET['page'] : 'home';
echo acme_theme_title($page) . "\n";
if ($page === 'orders') {
    acme_orders_render();
} else {
    public_gallery_render();
}
echo acme_theme_footer() . "\n";
