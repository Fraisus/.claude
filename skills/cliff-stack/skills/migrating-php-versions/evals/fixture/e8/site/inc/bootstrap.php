<?php
error_reporting(0);
date_default_timezone_set('Europe/Paris');

function load_page($name)
{
    $file = dirname(__DIR__) . '/content/' . basename($name) . '.json';
    return is_file($file) ? json_decode(file_get_contents($file), true) : array('title' => 'Page absente', 'summary' => '', 'rooms' => array());
}
