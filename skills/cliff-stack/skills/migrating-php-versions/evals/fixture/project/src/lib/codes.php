<?php
function is_known_code($code)
{
    return in_array($code, array(0, 10, 20));
}
