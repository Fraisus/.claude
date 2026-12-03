<?php
session_start();
require __DIR__ . '/helpers.inc';
require __DIR__ . '/vendor-lib/lib.php';

if (empty($_SESSION['token'])) {
    $_SESSION['token'] = md5(uniqid('', true));
}
$note = isset($_GET['note']) ? $_GET['note'] : null;
?>
<!doctype html>
<title>Orders</title>
<p><?php echo fixture_lib_greet('team'); ?>, note: <?php echo htmlspecialchars(label($note)); ?></p>
<form method="post" action="form.php">
<input type="hidden" name="token" value="<?php echo $_SESSION['token']; ?>">
<input name="items[]" value="a"><input name="items[]" value="b">
<button>Send</button>
</form>
