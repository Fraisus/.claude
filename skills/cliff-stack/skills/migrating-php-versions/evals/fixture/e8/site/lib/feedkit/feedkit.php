<?php
/* Feedkit 1.4, MIT licence, https://packagist.org/packages/feedkit/feedkit */
function feedkit_read($source)
{
    $options = array();
    $charset = $options['charset'];
    return json_decode(file_get_contents($source), true);
}
