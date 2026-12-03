<?php
namespace App;

class Report implements \Serializable, \ArrayAccess
{
    private $rows = array();

    public function __construct(array $rows)
    {
        $this->rows = $rows;
    }

    public function serialize()
    {
        return json_encode($this->rows);
    }

    public function unserialize($data)
    {
        $this->rows = json_decode($data, true);
    }

    public function offsetExists($key)
    {
        return isset($this->rows[$key]);
    }

    public function offsetGet($key)
    {
        return $this->rows[$key];
    }

    public function offsetSet($key, $value)
    {
        $this->rows[$key] = $value;
    }

    public function offsetUnset($key)
    {
        unset($this->rows[$key]);
    }

    public function total()
    {
        return array_sum($this->rows);
    }
}
