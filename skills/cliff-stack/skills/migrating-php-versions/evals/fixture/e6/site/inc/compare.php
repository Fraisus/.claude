<?php
function is_allowed_role($role)
{
    return in_array($role, array(0, 'admin', 'editor'));
}
