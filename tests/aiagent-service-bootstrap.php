<?php
/** Read-only service loading checks; never invokes an app endpoint or provider. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

$frameworkRoot = dirname(__DIR__);
$tenantRoot = $frameworkRoot . '/davvag-core/localhost';

if (isset($argv[1]) && $argv[1] === '--service') {
    define('PLUGIN_PATH', $frameworkRoot . '/plugins');
    define('PLUGIN_PATH_LOCAL', $tenantRoot . '/plugins');
    define('TENANT_RESOURCE_LOCATION', $tenantRoot);
    define('TENANT_RESOURCE_LOCATION_APPS', $tenantRoot . '/apps');
    define('SCHEMA_PATH', $tenantRoot . '/schemas');
    $descriptorFile = $argv[2];
    $descriptor = json_decode(file_get_contents($descriptorFile));
    $handler = $descriptor->serviceHandler;
    foreach (isset($descriptor->dependency->plugins) ? $descriptor->dependency->plugins : array() as $plugin) {
        if ($plugin->type !== 'php') { continue; }
        $base = $plugin->plugin_location === 'local' ? PLUGIN_PATH_LOCAL : PLUGIN_PATH;
        $file = $base . '/' . ltrim($plugin->location, '/');
        if (!is_file($file)) { throw new RuntimeException('Missing plugin: ' . $file); }
        require_once $file;
    }
    require_once dirname($descriptorFile) . '/' . $handler->file;
    $class = $handler->class;
    $service = new $class(array()); // Match component_manager.php service construction.
    $count = 0;
    foreach ($handler->methods as $name => $route) {
        $method = strtolower($route->method) . ucwords($name);
        if (!is_callable(array($service, $method)) && !is_callable(array($service, '__handle'))) {
            throw new RuntimeException('Missing service method: ' . $class . '::' . $method);
        }
        $count++;
    }
    $isCreator = strpos(str_replace('\\', '/', $descriptorFile), '/ai-agent-creator/') !== false;
    if (!$isCreator && class_exists('ai_agent_creator\\CreatorService', false)) {
        throw new RuntimeException('Consumer service still loads the creator app runtime.');
    }
    echo $count;
    exit;
}

$apps = 0;
$services = 0;
$methods = 0;
$failures = array();
foreach (glob($tenantRoot . '/apps/*/app.json') as $manifestFile) {
    $manifest = json_decode(file_get_contents($manifestFile));
    if (!isset($manifest->dependencies->plugins->local) || !in_array('AIAgent', $manifest->dependencies->plugins->local, true)) { continue; }
    $apps++;
    if (in_array('ai-agent-creator', $manifest->dependencies->apps, true)) {
        $failures[] = basename(dirname($manifestFile)) . ': stale creator app dependency';
    }
    foreach ($manifest->components as $code => $component) {
        if ($component->type !== 'service') { continue; }
        $descriptor = dirname($manifestFile) . '/' . $component->location . '/' . $code . '/component.json';
        $process = proc_open(array(PHP_BINARY, __FILE__, '--service', $descriptor), array(
            0 => array('pipe', 'r'), 1 => array('pipe', 'w'), 2 => array('pipe', 'w')
        ), $pipes, $frameworkRoot);
        fclose($pipes[0]);
        $output = stream_get_contents($pipes[1]); fclose($pipes[1]);
        $error = stream_get_contents($pipes[2]); fclose($pipes[2]);
        $status = proc_close($process);
        $label = basename(dirname($manifestFile)) . '/' . $code;
        if ($status !== 0 || !ctype_digit($output)) {
            $failures[] = $label . ': ' . trim($error . "\n" . $output);
        } else {
            echo 'PASS: ' . $label . ' (' . $output . " handlers)\n";
            $methods += (int)$output;
        }
        $services++;
    }
}
foreach ($failures as $failure) { fwrite(STDERR, 'FAIL: ' . $failure . "\n"); }
echo "$apps apps, $services services, $methods handlers, " . count($failures) . " failures.\n";
exit($failures ? 1 : 0);
