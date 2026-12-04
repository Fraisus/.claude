<?php
// Helper of symbol-check.mjs. It runs no file of the project. Argument: <marker>.
// stdin holds "u|<path>" (definitions and uses wanted) or "d|<path>" (definitions only), one per line;
// prints the marker, then JSON: what each file defines and uses (classes, functions), read from its tokens.
// Not followed: what is reached through an object, names built at run time (counted as "dynamic").

$builtinTypes = array_flip(array('self', 'static', 'parent', 'int', 'float', 'string', 'bool', 'array', 'callable', 'iterable', 'object', 'mixed', 'void', 'null', 'false', 'true', 'never'));
$optional = array();
foreach (array('T_NAME_QUALIFIED', 'T_NAME_FULLY_QUALIFIED', 'T_NAME_RELATIVE', 'T_ENUM', 'T_NULLSAFE_OBJECT_OPERATOR', 'T_ATTRIBUTE', 'T_FN', 'T_COALESCE', 'T_POW') as $name) {
    $optional[$name] = defined($name) ? constant($name) : -1;
}

/** Tokens without spaces and comments; the parts of a qualified name are merged into one 'name' token.
 *  The parser of this binary says which reserved words are plain names where they stand. $loose is set when it
 *  refuses the syntax of the file: the words are then read without the grammar. */
function simplify($code, $optional, &$loose)
{
    $out = array();
    $line = 1;
    $raw = null;
    if (defined('TOKEN_PARSE')) {
        try {
            $raw = @token_get_all($code, TOKEN_PARSE);
        } catch (Error $error) {
        }
    }
    $loose = $raw === null;
    foreach ($loose ? @token_get_all($code) : $raw as $token) {
        if (is_array($token)) {
            list($id, $text, $line) = $token;
            if ($id === T_WHITESPACE || $id === T_COMMENT || $id === T_DOC_COMMENT || $id === T_INLINE_HTML) {
                continue;
            }
        } else {
            $id = $text = $token;
        }
        // Without the grammar, a reserved word written after "::" or "->" still names a member.
        $before = $out ? $out[count($out) - 1][0] : null;
        if ($loose && is_int($id) && ($before === T_OBJECT_OPERATOR || $before === $optional['T_NULLSAFE_OBJECT_OPERATOR'] || ($before === T_DOUBLE_COLON && $id !== T_CLASS)) && preg_match('/^[a-z_]\w*$/i', $text)) {
            $id = T_STRING;
        }
        $isName = $id === T_STRING ||$id === T_NS_SEPARATOR || $id === $optional['T_NAME_QUALIFIED'] || $id === $optional['T_NAME_FULLY_QUALIFIED'] || $id === $optional['T_NAME_RELATIVE'];
        $last = count($out) - 1;
        if ($isName && $last >= 0 && $out[$last][0] === 'name' && ($id === T_NS_SEPARATOR || substr($out[$last][1], -1) === '\\')) {
            $out[$last][1] .= $text;
            continue;
        }
        // Before PHP 8, "namespace\name" is the keyword followed by a name.
        if ($isName && $id === T_NS_SEPARATOR && $last >= 0 && $out[$last][0] === T_NAMESPACE) {
            $out[$last] = array('name', 'namespace\\', $out[$last][2]);
            continue;
        }
        $out[] = array($isName ? 'name' : $id, $text, $line);
    }
    return $out;
}

/** A name whose bytes are not UTF-8 is carried as if written in Latin-1: two different names stay different in JSON. */
function portable($name)
{
    if (preg_match('//u', $name)) {
        return $name;
    }
    return preg_replace_callback('/[\x80-\xff]/', function ($byte) {
        return chr(0xC0 | (ord($byte[0]) >> 6)) . chr(0x80 | (ord($byte[0]) & 0x3F));
    }, $name);
}

function last_segment($name)
{
    $at = strrpos($name, '\\');
    return $at === false ? $name : substr($name, $at + 1);
}

function qualify($ns, $name)
{
    return ($ns === '' ? '' : $ns . '\\') . $name;
}

/** A class name as written, to its full name. */
function resolve_class($name, $ns, $imports)
{
    if ($name[0] === '\\') {
        return substr($name, 1);
    }
    if (stripos($name, 'namespace\\') === 0) {
        return qualify($ns, substr($name, 10));
    }
    $at = strpos($name, '\\');
    $first = strtolower($at === false ? $name : substr($name, 0, $at));
    if (isset($imports[$first])) {
        return $imports[$first] . ($at === false ? '' : substr($name, $at));
    }
    return qualify($ns, $name);
}

/** Reads the names of an import statement starting after `use`; returns the index of its last token.
 *  A kind written before the names holds for all of them, one written inside a group for its own name only. */
function read_imports($tokens, $i, &$classes, &$functions, &$constants)
{
    $statementKind = $kind = 'class';
    $prefix = '';
    $count = count($tokens);
    for (; $i < $count && $tokens[$i][0] !== ';'; $i++) {
        $token = $tokens[$i];
        if ($token[0] === T_FUNCTION || $token[0] === T_CONST) {
            $kind = $token[0] === T_FUNCTION ? 'function' : 'const';
            if ($prefix === '') {
                $statementKind = $kind;
            }
        } elseif ($token[0] === ',') {
            $kind = $statementKind;
        } elseif ($token[0] === '}') {
            $prefix = '';
        } elseif ($token[0] === 'name') {
            if (isset($tokens[$i + 1]) && $tokens[$i + 1][0] === '{') {
                $prefix = ltrim($token[1], '\\');
                continue;
            }
            $full = $prefix . ltrim($token[1], '\\');
            $alias = last_segment($full);
            if (isset($tokens[$i + 2]) && $tokens[$i + 1][0] === T_AS) {
                $alias = $tokens[$i + 2][1];
                $i += 2;
            }
            if ($kind === 'class') {
                $classes[strtolower($alias)] = $full;
            } elseif ($kind === 'function') {
                $functions[strtolower($alias)] = $full;
            } else {
                $constants[$alias] = $full;
            }
        }
    }
    return $i;
}

/** The types of a signature whose opening parenthesis is at $i: parameters, then the return type.
 *  In a parameter, every name before the variable is a type; default values come after it. */
function read_signature($tokens, $i, $useClass, &$skip, $arrow)
{
    $count = count($tokens);
    if ($i >= $count || $tokens[$i][0] !== '(') {
        return;
    }
    $closing = function ($i, $typed) use ($tokens, $count, $useClass, &$skip) {
        $depth = 0;
        $brackets = 0;
        $inType = true;
        for (; $i < $count; $i++) {
            list($id, $text, $line) = $tokens[$i];
            if ($id === '(') {
                $depth++;
            } elseif ($id === ')') {
                if (--$depth === 0) {
                    return $i;
                }
            } elseif ($id === '[' || $text === '#[') {
                $brackets++;
            } elseif ($id === ']') {
                $brackets--;
            } elseif ($id === ',' && $depth === 1 && $brackets === 0) {
                $inType = true;
            } elseif ($id === T_VARIABLE) {
                $inType = false;
            } elseif ($id === 'name' && $inType && $brackets === 0 && $typed) {
                $useClass($text, $line, 'type');
                $skip[$i] = true;
            }
        }
        return $i;
    };
    $i = $closing($i, true) + 1;
    // The variables a closure takes from its scope carry no type.
    if ($i < $count && $tokens[$i][0] === T_USE) {
        $i = $closing($i + 1, false) + 1;
    }
    if ($i >= $count || $tokens[$i][0] !== ':') {
        return;
    }
    for ($i++; $i < $count && $tokens[$i][0] !== '{' && $tokens[$i][0] !== ';' && $tokens[$i][0] !== $arrow; $i++) {
        if ($tokens[$i][0] === 'name') {
            $useClass($tokens[$i][1], $tokens[$i][2], 'type');
            $skip[$i] = true;
        }
    }
}

/** True when the parentheses opening at $i are followed by a brace: a declaration (the accessor of a property), never a call. */
function opens_a_body($tokens, $i)
{
    $count = count($tokens);
    for ($depth = 0; $i < $count; $i++) {
        if ($tokens[$i][0] === '(') {
            $depth++;
        } elseif ($tokens[$i][0] === ')' && --$depth === 0) {
            return $i + 1 < $count && $tokens[$i + 1][0] === '{';
        }
    }
    return false;
}

/** True when the names of a type (union, intersection, nullable) starting at $i end on a variable. */
function names_a_variable($tokens, $i)
{
    $count = count($tokens);
    for ($i++; $i < $count; $i++) {
        $token = $tokens[$i];
        if ($token[0] !== 'name' && !in_array($token[1], array('|', '&', '?', '(', ')'), true)) {
            return $token[0] === T_VARIABLE;
        }
    }
    return false;
}

/** The tokens of $arg from $from that sit outside any bracket; a bracketed group is given by its opening token. */
function top_level($arg, $from, $optional)
{
    $out = array();
    $depth = 0;
    for ($i = $from, $count = count($arg); $i < $count; $i++) {
        $id = $arg[$i][0];
        $opens = $id === '(' || $id === '[' || $id === '{' || $id === T_CURLY_OPEN || $id === T_DOLLAR_OPEN_CURLY_BRACES || $id === $optional['T_ATTRIBUTE'];
        if ($id === ')' || $id === ']' || $id === '}') {
            $depth--;
        }
        if ($depth === 0) {
            $out[] = $id;
        }
        if ($opens) {
            $depth++;
        }
    }
    return $out;
}

/** What an argument is written as. a: an array (literal, or a cast of one operand); n: a new object; l: a literal
 *  scalar; z: null; s: unpacked; k: a number by its writing (numeric cast of one operand, arithmetic, constants
 *  only); c:<function>: the result of one call of a function by its name; o: anything else. A named argument reads
 *  "name=shape". False: "f(...)", no call. */
function argument_shape($arg, $optional)
{
    $name = '';
    if (count($arg) > 2 && $arg[1][0] === ':' && preg_match('/^[a-z_\x80-\xff][\w\x80-\xff]*$/i', $arg[0][1])) {
        $name = portable($arg[0][1]) . '=';
        $arg = array_slice($arg, 2);
    }
    $first = $arg[0][0];
    $count = count($arg);
    if ($first === T_ELLIPSIS) {
        return $count === 1 ? false : 's';
    }
    $top = top_level($arg, 0, $optional);
    $shape = 'o';
    $operand = array('name', T_VARIABLE, T_OBJECT_OPERATOR, $optional['T_NULLSAFE_OBJECT_OPERATOR'], T_DOUBLE_COLON, '(', ')', '[', ']');
    if ($count === 1) {
        $word = strtolower($arg[0][1]);
        if ($first === 'name' && $word === 'null') {
            $shape = 'z';
        } elseif (in_array($first, array(T_CONSTANT_ENCAPSED_STRING, T_LNUMBER, T_DNUMBER), true) || ($first === 'name' && ($word === 'true' || $word === 'false'))) {
            $shape = 'l';
        }
    } elseif ($top === array('[', ']') || $top === array(T_ARRAY, '(', ')')) {
        $shape = 'a';
    } elseif ($first === T_ARRAY_CAST) {
        // Only the cast of one operand: "(array) $a ?: false" may still be false.
        if (!array_diff(array_slice($top, 1), $operand)) {
            $shape = 'a';
        }
    } elseif ($first === T_INT_CAST || $first === T_DOUBLE_CAST) {
        if (!array_diff(array_slice($top, 1), $operand)) {
            $shape = 'k';
        }
    } elseif ($first === T_NEW) {
        // "new X(...)" alone: anything read from the object afterwards is another value.
        $creation = array('name', T_VARIABLE, T_STATIC, T_CLASS, T_EXTENDS, T_IMPLEMENTS, $optional['T_ATTRIBUTE'], ']', ',', '(', ')', '{', '}');
        $rest = array_slice($top, 1);
        if (!array_diff($rest, $creation) && count(array_keys($rest, '(', true)) < 2) {
            $shape = 'n';
        }
    }
    if ($shape === 'o') {
        $ids = array_map(function ($token) { return $token[0]; }, $arg);
        $arithmetic = array_intersect($top, array('+', '-', '*', '/', '%', $optional['T_POW']));
        $mixed = array_intersect($top, array('.', '?', ':', $optional['T_COALESCE'], T_BOOLEAN_AND, T_BOOLEAN_OR, T_LOGICAL_AND, T_LOGICAL_OR, T_LOGICAL_XOR, '='));
        if ($top === array('name', '(', ')')) {
            $shape = 'c:' . strtolower(ltrim(portable($arg[0][1]), '\\'));
        } elseif (($arithmetic && !$mixed) || (!in_array(T_VARIABLE, $ids, true) && !in_array('(', $top, true) && !$mixed)) {
            $shape = 'k';
        }
    }
    return $name . $shape;
}

/** The shape of each argument of the call whose parenthesis opens at $i; null for "f(...)" and for a call without argument. */
function read_arguments($tokens, $i, $optional)
{
    $shapes = array();
    $arg = array();
    $depth = 0;
    // The interfaces of an anonymous class are separated by commas that separate no argument.
    $interfaces = false;
    for ($count = count($tokens); $i < $count; $i++) {
        $id = $tokens[$i][0];
        $closes = $id === ')' || $id === ']' || $id === '}';
        if ($depth === 1 && ($id === T_IMPLEMENTS || $id === '{')) {
            $interfaces = $id === T_IMPLEMENTS;
        }
        if ($closes && --$depth === 0 || ($id === ',' && $depth === 1 && !$interfaces)) {
            if ($arg) {
                $shape = argument_shape($arg, $optional);
                if ($shape === false) {
                    return null;
                }
                $shapes[] = $shape;
            }
            $arg = array();
            if ($closes) {
                break;
            }
            continue;
        }
        if ($depth > 0) {
            $arg[] = $tokens[$i];
        }
        if ($id === '(' || $id === '[' || $id === '{' || $id === T_CURLY_OPEN || $id === T_DOLLAR_OPEN_CURLY_BRACES || $id === $optional['T_ATTRIBUTE']) {
            $depth++;
        }
    }
    return $shapes ? $shapes : null;
}

/** uses: k = c (class), f (function), s (quoted name), x (constant), m (static call), n (class constant); h = how it is used; l = first line; c = times in the file.
 *  calls: each call of a function with its arguments, n and alt as in uses, a = their shapes. loose: read without the grammar. */
function analyse($code, $optional, $builtinTypes)
{
    $tokens = simplify($code, $optional, $loose);
    $count = count($tokens);
    $ns = '';
    $classImports = array();
    $functionImports = array();
    $constantImports = array();
    $depth = 0;
    $parens = 0;
    $classDepths = array();
    $classOpensAt = null;
    $skip = array();
    $uses = array();
    $out = array('classes' => array(), 'functions' => array(), 'constants' => array(), 'dynamic' => 0, 'calls' => array(), 'evals' => array(), 'loose' => $loose);
    $i = 0;
    $attributeUntil = 0;
    $use = function ($kind, $how, $name, $line, $alt = null) use (&$uses, &$i, &$attributeUntil) {
        // Inside an attribute nothing is looked up unless the code reads the attribute.
        if ($i < $attributeUntil && $kind !== 's') {
            $how = 'attribute';
        }
        // Constants keep their case.
        $key = $kind . '|' . $how . '|' . ($kind === 'x' || $kind === 'n' ? $name : strtolower($name)) . '|' . strtolower((string) $alt);
        if (isset($uses[$key])) {
            $uses[$key]['c']++;
            return;
        }
        $uses[$key] = array('k' => $kind, 'h' => $how, 'n' => portable($name), 'l' => $line, 'c' => 1);
        if ($alt !== null) {
            $uses[$key]['alt'] = portable($alt);
        }
    };
    $useClass = function ($name, $line, $how) use ($use, &$ns, &$classImports, $builtinTypes) {
        if (!isset($builtinTypes[strtolower($name)])) {
            $use('c', $how, resolve_class($name, $ns, $classImports), $line);
        }
    };
    $classKeywords = array(T_CLASS, T_INTERFACE, T_TRAIT, $optional['T_ENUM']);
    $notACall = array(T_OBJECT_OPERATOR, $optional['T_NULLSAFE_OBJECT_OPERATOR'], T_DOUBLE_COLON, T_FUNCTION, T_NEW, T_CONST);

    for ($i = 0; $i < $count; $i++) {
        list($id, $text, $line) = $tokens[$i];
        $next = $i + 1 < $count ? $tokens[$i + 1] : array(null, '', $line);
        $prev = $i > 0 ? $tokens[$i - 1] : array(null, '', $line);
        $inClassBody = $classDepths && end($classDepths) === $depth;

        // The name of a declared function, written with a reserved word.
        if (is_int($id) && $id !== T_VARIABLE && !empty($skip[$i])) {
            continue;
        }
        // A word this binary reserves may be a plain name under an older one, where "word(" calls a function.
        if (is_int($id) && $id !== T_ENCAPSED_AND_WHITESPACE && $next[0] === '(' && !in_array($prev[0], $notACall, true) && preg_match('/^[a-z_]\w*$/i', $text)) {
            $use('k', 'call', $text, $line);
        }
        if ($id === '(') {
            $parens++;
        } elseif ($id === ')') {
            $parens--;
        } elseif ($id === '{' || $id === T_CURLY_OPEN || $id === T_DOLLAR_OPEN_CURLY_BRACES) {
            $depth++;
            // The body of a class opens outside the arguments given to an anonymous one.
            if ($classOpensAt === $parens) {
                $classDepths[] = $depth;
                $classOpensAt = null;
            }
        } elseif ($id === '}') {
            if ($inClassBody) {
                array_pop($classDepths);
            }
            $depth--;
        } elseif ($id === T_EVAL) {
            $out['evals'][] = $line;
        } elseif ($id === T_CONST) {
            // Each name written before "=" is a constant; in a class, the names before it are its type.
            $start = $i + 1;
            $level = 0;
            for ($j = $i + 1; $j < $count && !($tokens[$j][0] === ';' && $level === 0); $j++) {
                $at = $tokens[$j][0];
                if ($at === '(' || $at === '[' || $at === '{') {
                    $level++;
                } elseif ($at === ')' || $at === ']' || $at === '}') {
                    $level--;
                } elseif ($at === ',' && $level === 0) {
                    $start = $j + 1;
                } elseif ($at === '=' && $level === 0 && $j - 1 >= $start && $tokens[$j - 1][0] === 'name') {
                    $skip[$j - 1] = true;
                    if (!$classDepths) {
                        $out['constants'][] = portable(last_segment($tokens[$j - 1][1]));
                    }
                    for ($k = $start; $k < $j - 1; $k++) {
                        if ($tokens[$k][0] === 'name') {
                            $useClass($tokens[$k][1], $tokens[$k][2], 'type');
                            $skip[$k] = true;
                        }
                    }
                }
            }
        } elseif ($id === T_NAMESPACE) {
            if ($next[0] === 'name') {
                $ns = $next[1];
                $classImports = $functionImports = $constantImports = array();
                $i++;
            } elseif ($next[0] === '{') {
                $ns = '';
                $classImports = $functionImports = $constantImports = array();
            }
        } elseif ($id === T_USE) {
            if ($prev[0] === ')') {
                continue;
            }
            if ($inClassBody) {
                for ($i++; $i < $count && $tokens[$i][0] !== ';' && $tokens[$i][0] !== '{'; $i++) {
                    if ($tokens[$i][0] === 'name') {
                        $useClass($tokens[$i][1], $tokens[$i][2], 'trait');
                    }
                }
                $i--;
            } elseif (!$classDepths) {
                $i = read_imports($tokens, $i + 1, $classImports, $functionImports, $constantImports);
            }
        } elseif (in_array($id, $classKeywords, true) && $prev[0] !== T_DOUBLE_COLON && $next[0] !== ':') {
            if ($next[0] === 'name' && $prev[0] !== T_NEW) {
                $out['classes'][] = portable(qualify($ns, $next[1]));
                $skip[$i + 1] = true;
            }
            $classOpensAt = $parens;
        } elseif ($id === T_EXTENDS || $id === T_IMPLEMENTS) {
            for ($j = $i + 1; $j < $count && ($tokens[$j][0] === 'name' || $tokens[$j][0] === ','); $j++) {
                if ($tokens[$j][0] === 'name') {
                    $useClass($tokens[$j][1], $tokens[$j][2], 'extends');
                    $skip[$j] = true;
                }
            }
        } elseif ($id === T_FUNCTION || $id === $optional['T_FN']) {
            $j = $i + 1;
            if ($j < $count && $tokens[$j][1] === '&') {
                $j++;
            }
            $reserved = $j + 1 < $count && is_int($tokens[$j][0]) && $tokens[$j + 1][0] === '(' && preg_match('/^[a-z_]\w*$/i', $tokens[$j][1]);
            if ($j < $count && ($tokens[$j][0] === 'name' || $reserved)) {
                // A function declared inside a method body is a plain function.
                if (!$inClassBody) {
                    $out['functions'][] = portable(qualify($ns, $tokens[$j][1]));
                }
                $skip[$j] = true;
                $j++;
            }
            read_signature($tokens, $j, $useClass, $skip, T_DOUBLE_ARROW);
        } elseif ($id === $optional['T_ATTRIBUTE']) {
            // Each attribute of the group is a class; its arguments are read like any code.
            $inner = 0;
            $brackets = 1;
            for ($j = $i + 1; $j < $count && $brackets > 0; $j++) {
                $token = $tokens[$j];
                if ($token[0] === '(') {
                    $inner++;
                } elseif ($token[0] === ')') {
                    $inner--;
                } elseif ($token[0] === '[') {
                    $brackets++;
                } elseif ($token[0] === ']') {
                    $brackets--;
                } elseif ($token[0] === 'name' && $inner === 0 && $brackets === 1 && ($tokens[$j - 1][0] === ',' || $j === $i + 1)) {
                    $useClass($token[1], $token[2], 'attribute');
                    $skip[$j] = true;
                }
            }
            $attributeUntil = $j;
        } elseif ($id === T_NEW || $id === T_INSTANCEOF) {
            if ($next[0] === 'name') {
                $useClass($next[1], $next[2], $id === T_NEW ? 'new' : 'instanceof');
                $skip[$i + 1] = true;
            } elseif ($next[0] === T_VARIABLE || $next[0] === '(') {
                $out['dynamic']++;
                $skip[$i + 1] = true;
            }
        } elseif ($id === T_CATCH) {
            for ($j = $i + 1; $j < $count && $tokens[$j][0] !== T_VARIABLE && $tokens[$j][0] !== ')'; $j++) {
                if ($tokens[$j][0] === 'name') {
                    $useClass($tokens[$j][1], $tokens[$j][2], 'catch');
                    $skip[$j] = true;
                }
            }
        } elseif ($id === T_VARIABLE && empty($skip[$i]) && ($next[0] === '(' || ($next[0] === T_DOUBLE_COLON && strtolower($text) !== '$this'))) {
            $out['dynamic']++;
        } elseif ($id === T_CONSTANT_ENCAPSED_STRING) {
            // A callback or a class given as text: 'name', 'Class::method'.
            $inner = str_replace('\\\\', '\\', substr($text, 1, -1));
            if (preg_match('/^\\\\?([A-Za-z_\x80-\xff][\w\x80-\xff]*(?:\\\\[A-Za-z_\x80-\xff][\w\x80-\xff]*)*)(?:::[A-Za-z_\x80-\xff][\w\x80-\xff]*)?$/', $inner, $found)) {
                $use('s', 'string', $found[1], $line);
            }
        } elseif ($id === 'name' && empty($skip[$i])) {
            if (in_array($prev[0], array(T_OBJECT_OPERATOR, $optional['T_NULLSAFE_OBJECT_OPERATOR'], T_DOUBLE_COLON), true)) {
                // A method, a property or a constant, also inside a text ("$this->prefix$name") and before "::".
            } elseif (strtolower($text) === 'enum' && $next[0] === 'name' && $optional['T_ENUM'] === -1) {
                $out['classes'][] = portable(qualify($ns, $next[1]));
                $skip[$i + 1] = true;
                $classOpensAt = $parens;
            } elseif ($next[0] === T_DOUBLE_COLON) {
                // Foo::class is only a text: it never loads the class.
                $member = $i + 2 < $count ? $tokens[$i + 2] : array(null, '');
                $asText = strtolower($member[1]) === 'class';
                $useClass($text, $line, $asText ? 'name' : 'static');
                // m: a static call; n: a constant of the class (or a case of an enum).
                if ($member[0] === 'name' && !$asText && !isset($builtinTypes[strtolower($text)])) {
                    $called = $i + 3 < $count && $tokens[$i + 3][0] === '(';
                    $use($called ? 'm' : 'n', $called ? 'method' : 'constant', resolve_class($text, $ns, $classImports) . '::' . $member[1], $line);
                }
            } elseif ($next[0] === '(' && !in_array($prev[0], $notACall, true) && !opens_a_body($tokens, $i + 1)) {
                $lower = strtolower($text);
                $global = null;
                if ($text[0] === '\\' || strpos($text, '\\') !== false) {
                    $called = resolve_class($text, $ns, $classImports);
                } elseif (isset($functionImports[$lower])) {
                    $called = $functionImports[$lower];
                } else {
                    // Only an unqualified, unimported call falls back to the global function.
                    $called = qualify($ns, $text);
                    $global = $ns === '' ? null : $text;
                }
                $use('f', 'call', $called, $line, $global);
                if (ltrim($lower, '\\') === 'define' && $i + 2 < $count && $tokens[$i + 2][0] === T_CONSTANT_ENCAPSED_STRING) {
                    $out['constants'][] = portable(last_segment(substr($tokens[$i + 2][1], 1, -1)));
                }
                $shapes = read_arguments($tokens, $i + 1, $optional);
                if ($shapes) {
                    $out['calls'][] = array('n' => portable($called), 'l' => $line, 'a' => $shapes) + ($global === null ? array() : array('alt' => portable($global)));
                }
            } elseif ($next[0] === T_VARIABLE || $next[0] === T_ELLIPSIS || ($inClassBody && names_a_variable($tokens, $i))) {
                $useClass($text, $line, 'type');
            } elseif (in_array($prev[0], array(T_GOTO, T_AS, T_INSTEADOF, T_PUBLIC, T_PROTECTED, T_PRIVATE), true)) {
                // A label, the alias of a method. The case of an enum and a key in a text ("$a[word]") stay candidates:
                // nothing in the tokens tells them from a constant without hiding real ones.
            } elseif (isset($constantImports[$text])) {
                $use('x', 'constant', $constantImports[$text], $line);
            } elseif (strpos(ltrim($text, '\\'), '\\') !== false) {
                // A constant written with its namespace is that one only: PHP falls back on no other.
                $use('x', 'constant', resolve_class($text, $ns, $classImports), $line);
            } elseif (!isset($builtinTypes[strtolower($text)]) && !($next[0] === ':' && in_array($prev[0], array('(', ',', ';', '{', '}'), true))) {
                // x: a bare name left over is a constant, or a word the binaries will not know (a label, a named argument).
                $use('x', 'constant', ltrim($text, '\\'), $line);
            }
        }
    }
    $out['uses'] = array_values($uses);
    return $out;
}

/** Lines where a comment opened by "#[" holds code after its closing bracket: under the binary that reads it so,
 *  that code (a method, a constant, a statement) does not exist. Empty under PHP 8, where "#[" is no comment. */
function code_after_attribute_comment($code)
{
    $lines = array();
    foreach (@token_get_all($code) as $token) {
        if (!is_array($token) || $token[0] !== T_COMMENT || strncmp($token[1], '#[', 2) !== 0) {
            continue;
        }
        if (attribute_comment_hides_code($token[1])) {
            $lines[] = $token[2];
        }
    }
    return $lines;
}

/** The comment is read as code without its "#": a bracket inside a string closes nothing, and what follows the
 *  attribute counts only when it is neither a comment nor another attribute with nothing behind it. */
function attribute_comment_hides_code($comment)
{
    $depth = 0;
    $closed = false;
    foreach (array_slice(@token_get_all('<?php ' . substr($comment, 1)), 1) as $token) {
        $text = is_array($token) ? $token[1] : $token;
        if (!$closed) {
            $depth += $text === '[' ? 1 : ($text === ']' ? -1 : 0);
            $closed = $depth === 0;
            continue;
        }
        if (!is_array($token) || ($token[0] !== T_WHITESPACE && $token[0] !== T_COMMENT && $token[0] !== T_DOC_COMMENT)) {
            return true;
        }
        if ($token[0] === T_COMMENT && strncmp($text, '#[', 2) === 0) {
            return attribute_comment_hides_code($text);
        }
    }
    return false;
}

foreach (array('token_get_all' => 'tokenizer', 'json_encode' => 'json') as $function => $extension) {
    if (!function_exists($function)) {
        fwrite(STDERR, 'the ' . $extension . ' extension is not loaded by this binary');
        exit(3);
    }
}
$report = array();
foreach (preg_split('/\R/', trim(stream_get_contents(STDIN))) as $entry) {
    $path = (string) substr($entry, 2);
    if ($path === '') {
        continue;
    }
    $code = @file_get_contents($path);
    if ($code === false) {
        $report[portable($path)] = null;
        continue;
    }
    $found = analyse($code, $optional, $builtinTypes);
    if ($entry[0] !== 'u') {
        unset($found['uses'], $found['calls'], $found['evals']);
    }
    // Before PHP 8 this opens a comment: the caller has such a binary read the file too.
    $found['attributeMark'] = strpos($code, '#[') !== false;
    $found['codeAfterAttribute'] = $found['attributeMark'] ? code_after_attribute_comment($code) : array();
    $found['grammar'] = defined('TOKEN_PARSE');
    $report[portable($path)] = $found;
}
echo isset($argv[1]) ? $argv[1] : '', json_encode($report);
