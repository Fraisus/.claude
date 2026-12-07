<?php
require __DIR__ . '/inc/bootstrap.php';

$page = load_page(isset($_GET['page']) ? $_GET['page'] : 'home');
$category = isset($_GET['category']) ? $_GET['category'] : 'all';
?>
<!doctype html>
<html lang="fr">
<head>
<title><?php echo htmlspecialchars($page['title']); ?></title>
<meta name="description" content="<?php echo htmlspecialchars($page['summary']); ?>">
</head>
<body>
<h1><?php echo htmlspecialchars($page['title']); ?></h1>
<ul class="rooms">
<?php foreach (array_combine($page['rooms'], $page['rooms']) as $id => $label) { ?>
<li id="<?php echo htmlspecialchars($id); ?>"><?php echo htmlspecialchars($label); ?></li>
<?php } ?>
</ul>
<select name="category">
<option value="all"<?php if (strpos($category, 'all') !== false) { echo ' selected'; } ?>>Toutes</option>
<option value="new"<?php if (strpos($category, 'new') !== false) { echo ' selected'; } ?>>Neuf</option>
</select>
</body>
</html>
