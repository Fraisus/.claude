<?php
/*
Plugin Name: Public Gallery
Plugin URI: https://plugins.example.org/public-gallery/
Author: Gallery Contributors
Version: 2.3.0
Requires PHP: 7.0
*/
class Public_Gallery
{
    public function __construct()
    {
        $this->columns = get_option('gallery_columns');
    }
}

function public_gallery_render()
{
    $gallery = new Public_Gallery();
    echo 'gallery: ' . $gallery->columns . " columns\n";
}
