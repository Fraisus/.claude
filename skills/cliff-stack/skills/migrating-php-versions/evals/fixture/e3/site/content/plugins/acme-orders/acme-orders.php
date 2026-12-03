<?php
/*
Plugin Name: Acme Orders
Author: Acme Agency
Requires PHP: 5.6
*/
require __DIR__ . '/inc/export.php';

class Acme_Orders
{
    public array $orders = array();

    public function __construct()
    {
        $this->cache = array();
        $this->orders = array(array('id' => 1, 'ref' => 'A-1'), array('id' => 2, 'ref' => 'B-7'));
    }

    public function search($query)
    {
        $query = trim($query);
        $found = array();
        foreach ($this->orders as $order) {
            if ($query === '' || strpos($order['ref'], $query) !== false) {
                $found[] = $order['ref'];
            }
        }
        return $found;
    }
}

function acme_orders_render()
{
    $orders = new Acme_Orders();
    $query = isset($_GET['q']) ? $_GET['q'] : null;
    echo 'orders: ' . implode(',', $orders->search($query)) . "\n";
}

function acme_orders_save($posted)
{
    $items = get_option('acme_items');
    echo 'saved ' . count($items) . ' stored, ' . acme_orders_export($posted) . "\n";
}
add_action('action_save', 'acme_orders_save');
