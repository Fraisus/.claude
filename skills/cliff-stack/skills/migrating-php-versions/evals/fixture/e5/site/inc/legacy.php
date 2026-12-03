<?php
function legacy_initial($name)
{
    return strtoupper($name{0});
}

function legacy_tags($tags)
{
    return implode($tags, ', ');
}
