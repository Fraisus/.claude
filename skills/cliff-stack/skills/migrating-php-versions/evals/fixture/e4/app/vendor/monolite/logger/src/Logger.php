<?php
namespace Monolite;

class Logger
{
    public function line($level, $message = null)
    {
        return strtoupper($level) . ' ' . strlen($message) . ' ' . $message;
    }
}
