<?php
require __DIR__ . '/version.php';
if (version_compare(PHP_VERSION, $cms_required_php, '<')) {
    die('This CMS needs PHP ' . $cms_required_php);
}
require __DIR__ . '/hooks.php';
foreach (glob(__DIR__ . '/../content/plugins/*/*.php') as $plugin) {
    require $plugin;
}
require __DIR__ . '/../content/themes/acme/functions.php';

function cms_run()
{
    if (isset($_GET['action'])) {
        do_action('action_' . $_GET['action'], $_POST);
        return;
    }
    do_action('before_render', isset($_GET['page']) ? $_GET['page'] : 'home');
    require __DIR__ . '/../content/themes/acme/index.php';
}
