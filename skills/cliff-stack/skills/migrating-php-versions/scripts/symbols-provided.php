<?php
// Helper of symbol-check.mjs: says what this binary provides with its configuration.
// stdin holds one question per line; prints its first argument, then the lines answered yes.
// "c|<class>", "f|<function>", "x|<constant>", "m|<class>::<method>", "n|<class>::<constant>": this binary provides it. "k|<word>": this binary reads the word as a keyword,
// so that "word(" is no call of a function under it. "p|<function>": answered "p|<function>|<JSON>" when PHP itself
// provides the function, with the name, the declared type and the variadic mark of each parameter. "r|<function>": answered
// "r|<function>|<return type>" when PHP itself provides the function, the type empty when it declares none.
// It declares no function and no class of its own: each would read as provided by PHP.
$mpvFound = array();
foreach (preg_split('/\R/', trim(stream_get_contents(STDIN))) as $mpvEntry) {
    $mpvName = (string) substr($mpvEntry, 2);
    if ($mpvName === '') {
        continue;
    }
    if ($mpvEntry[0] === 'k' && !function_exists('token_get_all')) {
        fwrite(STDERR, 'the tokenizer extension is not loaded by this binary: it cannot say which words it reserves');
        exit(3);
    }
    if ($mpvEntry[0] === 'k') {
        // Asked to the parser where it can be: a reserved word followed by a parenthesis may still compile as a call.
        try {
            $mpvTokens = defined('TOKEN_PARSE') ? token_get_all('<?php ' . $mpvName . '(1);', TOKEN_PARSE) : token_get_all('<?php ' . $mpvName . '(1);');
            $mpvYes = isset($mpvTokens[1]) && !(is_array($mpvTokens[1]) && $mpvTokens[1][0] === T_STRING);
        } catch (Exception $mpvError) {
            $mpvYes = true;
        } catch (Error $mpvError) {
            $mpvYes = true;
        }
    } elseif ($mpvEntry[0] === 'p') {
        // Read from the declaration, the function is never called.
        $mpvYes = false;
        $mpvFunction = function_exists($mpvName) ? new ReflectionFunction($mpvName) : null;
        if ($mpvFunction !== null && $mpvFunction->isInternal()) {
            $mpvParameters = array();
            foreach ($mpvFunction->getParameters() as $mpvParameter) {
                $mpvParameters[] = array($mpvParameter->getName(), $mpvParameter->hasType() ? (string) $mpvParameter->getType() : '', $mpvParameter->isVariadic());
            }
            $mpvFound[] = $mpvEntry . '|' . json_encode($mpvParameters);
        }
    } elseif ($mpvEntry[0] === 'r') {
        $mpvYes = false;
        $mpvFunction = function_exists($mpvName) ? new ReflectionFunction($mpvName) : null;
        if ($mpvFunction !== null && $mpvFunction->isInternal() && method_exists($mpvFunction, 'getReturnType')) {
            $mpvFound[] = $mpvEntry . '|' . ($mpvFunction->hasReturnType() ? (string) $mpvFunction->getReturnType() : '');
        }
    } elseif ($mpvEntry[0] === 'x') {
        $mpvYes = defined($mpvName);
    } elseif ($mpvEntry[0] === 'm' || $mpvEntry[0] === 'n') {
        $mpvClass = (string) strstr($mpvName, '::', true);
        $mpvKnown = class_exists($mpvClass, false) || interface_exists($mpvClass, false) || trait_exists($mpvClass, false);
        $mpvYes = $mpvKnown && ($mpvEntry[0] === 'm' ? method_exists($mpvClass, substr($mpvName, strlen($mpvClass) + 2)) : defined($mpvName));
    } elseif ($mpvEntry[0] === 'f') {
        $mpvYes = function_exists($mpvName);
    } else {
        $mpvYes = class_exists($mpvName, false) || interface_exists($mpvName, false) || trait_exists($mpvName, false) || (function_exists('enum_exists') && enum_exists($mpvName, false));
    }
    if ($mpvYes) {
        $mpvFound[] = $mpvEntry;
    }
}
echo isset($argv[1]) ? $argv[1] : '', implode("\n", $mpvFound);
