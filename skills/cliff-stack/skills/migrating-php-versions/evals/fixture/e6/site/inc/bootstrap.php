<?php
// Included by every page.
$accept = isset($_SERVER['HTTP_ACCEPT_LANGUAGE']) ? $_SERVER['HTTP_ACCEPT_LANGUAGE'] : '';
$quality_at = strpos($accept, ';', 5);
$site_lang = substr($accept, 0, 2) === '' ? 'en' : substr($accept, 0, 2);

function load_content($page)
{
    $file = __DIR__ . '/../content/' . basename($page) . '.json';
    return is_file($file) ? json_decode(file_get_contents($file), true) : array();
}

function render_component($name, $content, $editing = false)
{
    require __DIR__ . '/../components/' . basename($name) . '.php';
}
