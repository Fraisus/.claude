<?php
namespace App;

use Monolite\Logger;

class Kernel
{
    public function run($name)
    {
        $report = new Report(array('a' => 2, 'b' => 3));
        $copy = unserialize(serialize($report));
        $logger = new Logger();
        $label = $name === '' ? null : $name;
        return $logger->line('info', $label) . ' total=' . $copy->total() . ' a=' . $copy['a'] . ' key=' . $this->key($name);
    }

    private function key($name)
    {
        return (string) @strpos('reports', $name);
    }
}
