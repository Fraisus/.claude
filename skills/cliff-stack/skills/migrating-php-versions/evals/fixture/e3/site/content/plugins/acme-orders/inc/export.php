<?php
function acme_orders_export($posted)
{
    $refs = isset($posted['refs']) ? $posted['refs'] : array();
    return 'export ' . implode(';', (array) $refs);
}
