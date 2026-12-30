<?php
/** Real SOSSData/SQLite contract check using an isolated temporary tenant. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$framework = dirname(__DIR__);
$tenant = $framework . '/davvag-core/localhost';
$plugin = getenv('DAVVAG_TEST_AGENT_PLUGIN') ?: $tenant . '/plugins/AIAgent';
$schema = getenv('DAVVAG_TEST_AGENT_SCHEMA') ?: $tenant . '/schemas/ai_agent_sessions.json';
$root = sys_get_temp_dir() . '/ai-session-database-' . bin2hex(random_bytes(6));
mkdir($root . '/schemas', 0770, true);
copy($schema, $root . '/schemas/ai_agent_sessions.json');
define('TENANT_RESOURCE_LOCATION', $root);
define('SCHEMA_PATH', $root . '/schemas');
define('MEDIA_FOLDER', $root . '/media');
define('DATASTORE_DOMAIN', 'offline-session-db');
define('SQLITE_DATABASE_DIRECTORY', $root . '/databases');
$GLOBALS['ENGINE_CONFIG'] = (object)array('DAVVAG_DATA' => (object)array(
    DATASTORE_DOMAIN => (object)array('connector' => 'sqlite')
));
class Auth {
    public static function Autendicate() { return (object)array('userid' => 'offline-test'); }
    public static function ViewObjects() { return array(0); }
}
require_once $framework . '/plugins/sossdata/SOSSData.php';
require_once $framework . '/plugins/phpcache/cache.php';
require_once $plugin . '/SessionStore.php';
function databaseExpect($condition, $message) {
    if (!$condition) throw new RuntimeException($message);
}
function cleanDatabaseFixture($path) {
    foreach (new DirectoryIterator($path) as $entry) {
        if ($entry->isDot()) continue;
        if ($entry->isDir()) cleanDatabaseFixture($entry->getPathname());
        else unlink($entry->getPathname());
    }
    rmdir($path);
}
try {
    $blocked = SOSSData::Query('ai_agent_sessions', '');
    databaseExpect(empty($blocked->success), 'Session rows must reject unscoped CRUD.');
    $session = array('agentCode' => 'fixture', 'profileId' => 'customer', 'sessionId' => 'conversation',
        'history' => array(array('role' => 'user', 'content' => str_repeat('සිංහල ', 12000))),
        'context' => array('nested' => array('attachment' => array('url' => 'data:image/png;base64,cG5n'))),
        'messageCount' => 1, 'createdAt' => gmdate('c'), 'updatedAt' => gmdate('c'));
    $key = hash('sha256', 'fixture|customer|conversation');
    $store = new davvag_ai_agent\SessionStore($root . '/data/ai-agent-creator');
    $lock = $store->lock($key);
    try {
        databaseExpect($store->load($key) === null, 'Missing conversation should be empty.');
        $store->save($key, $session);
    } finally { $store->unlock($lock); }
    CacheData::deleteSharedObject($key, $store::CACHE_SCOPE);
    databaseExpect($store->load($key) === $session, 'Real database must preserve large nested Unicode history.');
    $session['messageCount'] = 2;
    $store->save($key, $session);
    CacheData::deleteSharedObject($key, $store::CACHE_SCOPE);
    databaseExpect((new davvag_ai_agent\SessionStore($root . '/data/ai-agent-creator'))->load($key) === $session,
        'Real database update must continue the existing conversation.');
    $store->clear($key);
    databaseExpect($store->load($key) === null, 'Clear must delete the real row and cached history.');
    $store->clear($key);
    echo "PASS: real SOSSData session schema, privacy, insert, update, cache recovery and deletion\n";
} finally {
    SOSSData::Close();
    cleanDatabaseFixture($root);
}
