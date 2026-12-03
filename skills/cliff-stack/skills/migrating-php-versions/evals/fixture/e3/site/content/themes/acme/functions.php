<?php
function acme_theme_footer()
{
    return 'Acme ' . strftime('%Y');
}

function acme_theme_title($page)
{
    return ucfirst($page) . ' - ' . get_option('site_name');
}
