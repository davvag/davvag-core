<?php
/** Offline billing service regression tests. No live database or project records are changed. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once ($argv[1] ?? dirname(__DIR__) . '/davvag-core/localhost/apps/task-tracker/services/taskapi/billing.php');

class CacheData { public static function clearObjects($namespace) {} }
class SOSSData {
    public static $saved = array();
    public static $writes = 0;
    public static $failWrite = false;
    public static function WithServiceNamespaces($namespaces, $callback) { return $callback(); }
    public static function Query($namespace, $query, ...$args) {
        $id = intval(substr($query, strpos($query, ':') + 1));
        if ($namespace === 'products') { $rows = $id === 11 ? array((object) array('itemid' => 11, 'name' => 'Consulting')) : array(); }
        elseif ($namespace === 'profile') { $rows = $id === 5 ? array((object) array('id' => 5, 'name' => 'Billing Customer')) : array(); }
        elseif ($namespace === 'task_manager_projects') { $rows = $id === 7 ? array((object) array('projectId' => 7, 'name' => 'Project A')) : array(); }
        else { $rows = isset(self::$saved[$id]) ? array(unserialize(serialize(self::$saved[$id]))) : array(); }
        return (object) array('success' => true, 'result' => $rows);
    }
    public static function Insert($namespace, $data) {
        if (self::$failWrite || isset(self::$saved[$data->projectId])) { return (object) array('success' => false); }
        self::$saved[$data->projectId] = unserialize(serialize($data));
        self::$writes++;
        return (object) array('success' => true);
    }
    public static function UpdateIf($namespace, $data, $conditions) {
        if (self::$failWrite) { return (object) array('success' => false); }
        $match = isset(self::$saved[$data->projectId]) && self::$saved[$data->projectId]->revision === $conditions['revision'];
        if ($match) { self::$saved[$data->projectId] = unserialize(serialize($data)); self::$writes++; }
        return (object) array('success' => true, 'affectedRows' => $match ? 1 : 0);
    }
}
class BillingTestCurrency {
    public function activeCurrencies() { return array((object) array('code' => 'USD', 'name' => 'US Dollar', 'isBase' => 'Y')); }
    public function defaultCurrency() { return $this->activeCurrencies()[0]; }
    public function requireActiveCurrency($code) {
        if ($code !== 'USD') { throw new InvalidArgumentException('The selected currency is not active.'); }
        return $this->defaultCurrency();
    }
}
class BillingTestService {
    use TaskManagerBilling;
    private $projectNamespace = 'task_manager_projects';
    public $allowed = true;
    private function billingCurrencyService() { return new BillingTestCurrency(); }
    private function canAccessProject($id) { return $this->allowed; }
    private function body($req) { return $req; }
    private function taskTypes() { return array('Support', 'Development'); }
    private function canonicalTaskType($input) {
        foreach ($this->taskTypes() as $type) { if (strcasecmp(trim($input), $type) === 0) { return $type; } }
        return null;
    }
}
class BillingTestResponse {
    public $error = null;
    public function SetError($message) { $this->error = $message; }
}
$checks = 0;
function check($value, $message) { global $checks; $checks++; if (!$value) { throw new RuntimeException($message); } }
function request($revision = 0) {
    return (object) array('projectId' => 7, 'customerId' => 5, 'customerName' => 'Forged customer', 'currencyCode' => 'USD', 'billingCycle' => 'monthly', 'revision' => $revision,
        'rates' => array((object) array('taskType' => 'support', 'productId' => 11, 'productName' => 'Forged name', 'price' => '120.125', 'unit' => 'hour')));
}
function reject($service, $req, $message) {
    $res = new BillingTestResponse(); $writes = SOSSData::$writes;
    check($service->postSaveProjectBillingSettings($req, $res) === null && is_string($res->error), $message);
    check(SOSSData::$writes === $writes, 'Invalid request mutated settings: ' . $message);
}
$service = new BillingTestService(); $response = new BillingTestResponse();
$empty = $service->postProjectBillingSettings((object) array('projectId' => 7), $response);
check($empty->revision === 0 && $empty->rates === array(), 'An unconfigured project should load safely.');
$saved = $service->postSaveProjectBillingSettings(request(), $response);
check($saved->revision === 1 && $saved->rates[0]->taskType === 'Support', 'First save and canonical type.');
check($saved->rates[0]->productName === 'Consulting', 'Product labels must come from the server.');
check($saved->customerId === 5 && $saved->customerName === 'Billing Customer', 'Customer labels must come from the selected profile on the server.');
check($service->postProjectBillingSettings((object) array('projectId' => 7), $response) == $saved, 'Settings must survive reload.');
reject($service, request(), 'Duplicate first saves must not replace existing settings.');
foreach (array('daily', 'monthly', 'quarterly', 'yearly') as $cycle) {
    $req = request(SOSSData::$saved[7]->revision); $req->billingCycle = $cycle; $req->rates[0]->unit = 'minute';
    $saved = $service->postSaveProjectBillingSettings($req, new BillingTestResponse());
    check($saved && $saved->billingCycle === $cycle && $saved->rates[0]->unit === 'minute', 'Supported cycle and minute price: ' . $cycle);
}
reject($service, request(1), 'Stale updates must not overwrite a newer save.');
$revision = SOSSData::$saved[7]->revision;
foreach (array(0, 999, '5,id:6', array(5)) as $customerId) {
    $req = request($revision); $req->customerId = $customerId; reject($service, $req, 'Invalid billing customer');
}
$req = request($revision); unset($req->customerId); reject($service, $req, 'Missing billing customer');
foreach (array('currencyCode' => 'ZZZ', 'billingCycle' => 'weekly', 'projectId' => '7,projectId:8', 'revision' => -1) as $field => $value) {
    $req = request($revision); $req->$field = $value; reject($service, $req, 'Invalid ' . $field);
}
foreach (array(-1, '', 'NaN', INF, 1000000001, array(12)) as $price) {
    $req = request($revision); $req->rates[0]->price = $price; reject($service, $req, 'Invalid price');
}
foreach (array('productId' => 999, 'unit' => 'day', 'taskType' => 'Unknown') as $field => $value) {
    $req = request($revision); $req->rates[0]->$field = $value; reject($service, $req, 'Invalid rate ' . $field);
}
$req = request($revision); $req->rates[] = clone $req->rates[0]; reject($service, $req, 'Duplicate task type');
$service->allowed = false;
reject($service, request($revision), 'Project permission is required on writes.');
$response = new BillingTestResponse();
check($service->postProjectBillingSettings((object) array('projectId' => 7), $response) === null && $response->error, 'Project permission is required on reads.');
$service->allowed = true;
$response = new BillingTestResponse();
check($service->postProjectBillingSettings((object) array('projectId' => 99), $response) === null && $response->error, 'Even administrators cannot bill nonexistent projects.');
SOSSData::$failWrite = true;
reject($service, request($revision), 'Database write errors must be reported.');
SOSSData::$failWrite = false;
$req = request($revision); $req->rates[0]->price = 0;
check($service->postSaveProjectBillingSettings($req, new BillingTestResponse())->rates[0]->price === 0.0, 'An explicit zero rate is valid.');
$req = request(SOSSData::$saved[7]->revision); $req->rates = array();
check($service->postSaveProjectBillingSettings($req, new BillingTestResponse())->rates === array(), 'Removing all mappings persists.');
unset(SOSSData::$saved[7]->customerId, SOSSData::$saved[7]->customerName);
$legacy = $service->postProjectBillingSettings((object) array('projectId' => 7), new BillingTestResponse());
check($legacy->customerId === 0 && $legacy->customerName === '', 'Legacy settings must load with an unmapped customer.');
SOSSData::$saved[7]->rates = 'invalid json'; $response = new BillingTestResponse();
check($service->postProjectBillingSettings((object) array('projectId' => 7), $response) === null && $response->error, 'Unreadable rates must not silently become an empty configuration.');
echo "Passed $checks billing service checks.\n";
