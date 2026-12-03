<?php
$cms_hooks = array();

function add_action($tag, $callback)
{
    global $cms_hooks;
    $cms_hooks[$tag][] = $callback;
}

function do_action($tag = '', $arg)
{
    global $cms_hooks;
    if (!empty($cms_hooks[$tag])) {
        foreach ($cms_hooks[$tag] as $callback) {
            call_user_func($callback, $arg);
        }
    }
}

function get_option($name)
{
    $file = __DIR__ . '/../data/options.json';
    $all = is_file($file) ? json_decode(file_get_contents($file), true) : array();
    return isset($all[$name]) ? $all[$name] : null;
}
