<?php
/** Offline service regression tests, using the real SOSSData facade with an in-memory adapter. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$framework = dirname(__DIR__);
$tenant = $argv[1] ?? $framework . '/davvag-core/localhost';
define('PLUGIN_PATH', $framework . '/plugins');
define('PLUGIN_PATH_LOCAL', $framework . '/davvag-core/localhost/plugins');
define('TENANT_RESOURCE_LOCATION', $framework . '/davvag-core/localhost');
define('SCHEMA_PATH', $tenant . '/schemas');
define('DATASTORE_DOMAIN', 'billing-estimate-offline-test');
define('MEDIA_FOLDER', sys_get_temp_dir() . '/davvag-estimate-offline-unused');
require_once $tenant . '/apps/task-billing-estimates/services/estimateapi/service.php';

class EstimateMemoryStore {
    public $rows = array(); public $writes = 0; public $failWrite = false; public $failGuardOnce = false; private $transaction = false;
    public function Query($namespace, $query, ...$args) {
        $advanced = is_array($query);
        if ($advanced) { $conditions = $query['conditions']; }
        else { $parts = explode(':', urldecode($query), 2); $conditions = array(array('column' => $parts[0], 'operator' => '=', 'value' => $parts[1] ?? '')); }
        $rows = array_values(array_filter($this->rows[$namespace] ?? array(), function ($row) use ($conditions) {
            foreach ($conditions as $condition) {
                $actual = $row->{$condition['column']} ?? null; $value = $condition['value'];
                switch ($condition['operator']) {
                    case '=': $match = strval($actual) === strval($value); break;
                    case 'IN': $match = in_array($actual, $value, true); break;
                    case '<=': $match = $actual <= $value; break;
                    case '>=': $match = $actual >= $value; break;
                    default: throw new RuntimeException('Unsupported test condition.');
                }
                if (!$match) { return false; }
            }
            return true;
        }));
        if ($advanced && !empty($query['sorting'])) {
            $sort = $query['sorting'][0]; usort($rows, function ($a, $b) use ($sort) { return ($a->{$sort['column']} <=> $b->{$sort['column']}) * ($sort['direction'] === 'DESC' ? -1 : 1); });
        }
        $rows = array_slice($rows, $advanced ? ($query['pageFrom'] ?? 0) : ($args[3] ?? 0), $advanced ? ($query['pageSize'] ?? 1000) : ($args[2] ?? 1000));
        return (object) array('success' => true, 'result' => unserialize(serialize($rows)));
    }
    public function Insert($namespace, $object, ...$args) {
        if ($this->failWrite) { return (object) array('success' => false); }
        $id = $namespace === 'task_billing_project_mutex' ? $object->projectId : count($this->rows[$namespace] ?? array()) + 1;
        if (isset($this->rows[$namespace][$id])) { return (object) array('success' => false); }
        $this->writes++;
        $object = unserialize(serialize($object)); if ($namespace === 'task_billing_estimate_temp') { $object->estimateId = $id; }
        $this->rows[$namespace][$id] = $object;
        return (object) array('success' => true, 'result' => (object) array('generatedId' => $id));
    }
    public function UpdateIf($namespace, $object, $conditions, ...$args) {
        if ($this->failWrite) { return (object) array('success' => false); }
        if ($namespace === 'task_billing_project_mutex' && $this->failGuardOnce) { $this->failGuardOnce = false; return (object) array('success' => true, 'affectedRows' => 0); }
        $id = $namespace === 'task_billing_project_mutex' ? $object->projectId : $object->estimateId;
        $old = $this->rows[$namespace][$id] ?? null;
        $match = $old !== null;
        foreach ($conditions as $field => $value) { $match = $match && $old->$field === $value; }
        if ($match) { $this->writes++; $this->rows[$namespace][$id] = unserialize(serialize($object)); }
        return (object) array('success' => true, 'affectedRows' => $match ? 1 : 0);
    }
    public function Transaction($namespaces, $callback, ...$args) {
        if ($this->transaction) { throw new RuntimeException('Nested transaction.'); }
        $this->transaction = true; $before = serialize($this->rows); $writes = $this->writes;
        try { return $callback(); }
        catch (Throwable $error) { $this->rows = unserialize($before); $this->writes = $writes; throw $error; }
        finally { $this->transaction = false; }
    }
}
class EstimateTestTracker {
    public $allowed = true; public $reportFails = false; public $settings; public $rows;
    public function __construct() {
        $this->settings = (object) array('revision' => 2, 'customerId' => 5, 'customerName' => 'Customer', 'billingCycle' => 'monthly', 'currencyCode' => 'USD', 'rates' => array(
            (object) array('taskType' => 'Development', 'productId' => 11, 'productName' => 'Work', 'price' => 100, 'unit' => 'hour'),
            (object) array('taskType' => 'Support', 'productId' => 11, 'productName' => 'Work', 'price' => 2.5, 'unit' => 'minute')));
        $this->rows = array(
            (object) array('logId' => 1, 'taskId' => 1, 'taskSubject' => 'Task A', 'workDate' => '2026-12-01', 'taskType' => 'Development', 'durationInMinutes' => 61),
            (object) array('logId' => 2, 'taskId' => 2, 'taskSubject' => 'Task B', 'workDate' => '2026-12-02', 'taskType' => 'Support', 'durationInMinutes' => 7));
    }
    public function postProjectDetails($req, $res) { return (object) array('project' => $this->allowed ? (object) array('projectId' => $req->Body()->projectId, 'name' => 'Example') : null); }
    public function postProjectBillingSettings($req, $res) { return $this->settings; }
    public function postWorkLogDetailed($req, $res) {
        if ($this->reportFails) { $res->SetError('Report failed'); return null; }
        $body = $req->Body();
        if ($body->startDate > $body->endDate || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $body->startDate)) { $res->SetError('Invalid range'); return null; }
        return (object) array('filters' => $body, 'rows' => array_values(array_filter($this->rows, function ($row) use ($body) { return empty($body->taskType) || $row->taskType === $body->taskType; })));
    }
}
class EstimateTestCurrencies {
    public function requireActiveCurrency($code) {
        if ($code !== 'USD') { throw new InvalidArgumentException('Inactive currency'); }
        return (object) array('code' => 'USD', 'decimalPlaces' => 2);
    }
}
class EstimateTestService extends \task_billing_estimates\EstimateService {
    public $testTracker;
    public function __construct() { $this->testTracker = new EstimateTestTracker(); }
    protected function tracker() { return $this->testTracker; }
    protected function currencies() { return new EstimateTestCurrencies(); }
}
class EstimateTestResponse { public $error; public function SetError($value) { $this->error = $value; } }
function req($body) { return new \task_billing_estimates\EstimateRequest((object) $body); }
$checks = 0;
function check($value, $message) { global $checks; $checks++; if (!$value) { throw new RuntimeException($message); } }
$memory = new EstimateMemoryStore();
$memory->rows['profile'][1] = (object) array('id' => 5, 'name' => 'Customer', 'email' => 'customer@example.test', 'contactno' => '123');
$memory->rows['profile'][2] = (object) array('id' => 6, 'name' => 'New Mapped Customer', 'email' => 'new@example.test', 'contactno' => '456');
$memory->rows['products'][1] = (object) array('itemid' => 11, 'name' => 'Work');
$memory->rows['tax_master'][1] = (object) array('id' => 1, 'code' => 'VAT', 'name' => 'Tax', 'rate' => 10, 'status' => 'active', 'applyTo' => 'invoice');
$property = new ReflectionProperty('SOSSData', 'DavvagData'); $property->setValue(null, array(DATASTORE_DOMAIN => $memory));
$service = new EstimateTestService();
$scope = array('projectId' => 7, 'period' => 'specific', 'startDate' => '2026-12-01', 'endDate' => '2026-12-31', 'taskType' => '');
$saved = $service->postGenerate(req($scope), new EstimateTestResponse());
check($saved && $saved->estimateId === 1 && $saved->revision === 1, 'Generation must persist a draft.');
check($saved->customerId === 5 && $saved->customerName === 'Customer', 'Generation must inherit the project billing customer.');
check($saved->snapshot->totalMinutes === 68 && abs($saved->snapshot->subtotal - 119.17) < .00001, 'Use exact minutes with per-hour and per-minute prices.');
$loaded = $service->postDetails(req(array('estimateId' => 1)), new EstimateTestResponse());
check($loaded->snapshot == $saved->snapshot, 'Snapshot must survive reopening.');
$service->testTracker->rows[0]->durationInMinutes = 120;
check($service->postDetails(req(array('estimateId' => 1)), new EstimateTestResponse())->snapshot->totalMinutes === 68, 'Logs changing must not silently alter saved estimates.');
$regen = $service->postGenerate(req(array('estimateId' => 1, 'revision' => 1, 'projectId' => 99)), new EstimateTestResponse());
check($regen->estimateId === 1 && $regen->revision === 2 && $regen->projectId === 7 && $regen->snapshot->totalMinutes === 127, 'Regeneration replaces the same draft using its saved scope.');
$response = new EstimateTestResponse();
check($service->postGenerate(req(array('estimateId' => 1, 'revision' => 1)), $response) === null && $response->error, 'Stale regeneration must fail.');
$service->testTracker->reportFails = true; $before = serialize($memory->rows['task_billing_estimate_temp']);
check($service->postGenerate(req(array('estimateId' => 1, 'revision' => 2)), new EstimateTestResponse()) === null, 'Failed reports must not regenerate.');
check(serialize($memory->rows['task_billing_estimate_temp']) === $before, 'A failed regeneration must retain the previous snapshot.');
$service->testTracker->reportFails = false;
$service->testTracker->allowed = false;
check($service->postDetails(req(array('estimateId' => 1)), new EstimateTestResponse()) === null, 'Saved estimates require project access.');
check($service->postGenerate(req($scope), new EstimateTestResponse()) === null, 'Generation requires project access.');
$service->testTracker->allowed = true;
$draft = $service->postInvoiceDraft(req(array('estimateId' => 1, 'revision' => 2, 'customerId' => 5)), new EstimateTestResponse());
check($draft && count($draft->input->InvoiceItems) === 2, 'Task types sharing a product must retain separate invoice work lines.');
check($draft->input->InvoiceItems[0]->qty == 2 && $draft->input->InvoiceItems[0]->price === 100.0 && $draft->input->InvoiceItems[0]->uom === 'Hourly', 'Hourly lines must carry decimal hours and the configured rate.');
check($draft->input->InvoiceItems[1]->qty === 7 && $draft->input->InvoiceItems[1]->price === 2.5 && $draft->input->InvoiceItems[1]->uom === 'Minutes', 'Minute lines must carry minutes and the configured per-minute rate.');
$summaries = \task_billing_estimates\EstimateCalculator::productSummaries($draft->input->InvoiceItems, 2);
check(count($summaries) === 1 && $summaries[0]->total === 217.5, 'Legacy product summaries preserve the invoice amount without key collisions.');
check($draft->input->InvoiceItems[0]->price === 100.0, 'Compatibility summaries must not mutate the displayed invoice work lines.');
$transaction = (object) array('billingEstimateId' => 1, 'billingEstimateRevision' => $draft->estimate->revision, 'profileId' => 5, 'taxid' => 1, 'subtotal' => 1, 'total' => 1, 'currencycode' => 'FAKE');
$claim = $service->claimInvoice($transaction, new EstimateTestResponse());
check($transaction->subtotal === 217.5 && $transaction->total === 239.25 && $transaction->currencycode === 'USD', 'Invoice amounts, customer and currency must be authoritative.');
check(count($transaction->InvoiceItems) === 2 && $transaction->InvoiceItems[0]->uom === 'Hourly' && $transaction->InvoiceItems[0]->qty == 2, 'Invoice save must use authoritative time quantities and rates.');
check(count(json_decode($transaction->detailsString)) === 2, 'The saved invoice document must retain all work lines.');
$rejected = false; try { $service->claimInvoice($transaction, new EstimateTestResponse()); } catch (Exception $error) { $rejected = true; }
check($rejected, 'Concurrent or duplicate invoice claims must fail.');
check($service->postGenerate(req(array('estimateId' => 1, 'revision' => $claim->revision)), new EstimateTestResponse()) === null, 'An in-progress invoice must not be regenerated.');
$finished = $service->finishInvoice($claim, 987);
check($finished->status === 'invoiced' && $finished->invoiceNo === 987, 'Successful invoices must link back to their estimate.');
check($service->postInvoiceDraft(req(array('estimateId' => 1, 'revision' => $finished->revision, 'customerId' => 5)), new EstimateTestResponse()) === null, 'Invoiced estimates must not issue another invoice draft.');
check($service->postGenerate(req($scope), new EstimateTestResponse()) === null, 'A different estimate must not rebill an invoiced scope.');
$memory->rows['orderheader'][1] = (object) array('invoiceNo' => 987, 'billingEstimateId' => 1, 'status' => 'cancelled', 'profileId' => 5, 'currencycode' => 'USD');
$cancelled = $service->invoiceCancelled(987);
check($cancelled->status === 'cancelled' && $cancelled->invoiceNo === 987, 'Cancellation unlocks billing while retaining the historical invoice ID.');
$service->testTracker->settings->rates = array();
$partial = $service->postGenerate(req($scope), new EstimateTestResponse());
check($partial && $partial->snapshot->unpricedMinutes === 127 && count($partial->snapshot->warnings) === 2, 'Unmapped work must be explicit, not silently priced at zero.');
check($service->postInvoiceDraft(req(array('estimateId' => $partial->estimateId, 'revision' => 1, 'customerId' => 5)), new EstimateTestResponse()) === null, 'Partial estimates must not be invoiced.');
$service->testTracker = new EstimateTestTracker();
$recoverable = $service->postGenerate(req($scope), new EstimateTestResponse());
$draft = $service->postInvoiceDraft(req(array('estimateId' => $recoverable->estimateId, 'revision' => 1, 'customerId' => 5)), new EstimateTestResponse());
$transaction = (object) array('billingEstimateId' => $recoverable->estimateId, 'billingEstimateRevision' => $draft->estimate->revision, 'profileId' => 5, 'taxid' => 0);
$claim = $service->claimInvoice($transaction, new EstimateTestResponse());
$memory->rows['orderheader'][1] = (object) array('billingEstimateId' => $recoverable->estimateId, 'invoiceNo' => 1234, 'profileId' => 5, 'currencycode' => 'USD');
$memory->rows['orderdetails'][1] = (object) array('invoiceNo' => 1234, 'itemid' => 11);
$recovered = $service->postDetails(req(array('estimateId' => $recoverable->estimateId)), new EstimateTestResponse());
check($recovered->status === 'invoiced' && $recovered->invoiceNo === 1234, 'Reload must recover a persisted invoice when the completion link was interrupted.');
$memory->rows['orderheader'][1]->status = 'cancelled'; $service->invoiceCancelled(1234);
$bad = $scope; $bad['startDate'] = array('invalid');
check($service->postGenerate(req($bad), new EstimateTestResponse()) === null, 'Malformed date payloads must fail safely.');
$memory->failWrite = true;
check($service->postGenerate(req($scope), new EstimateTestResponse()) === null, 'Storage failures must not report a saved draft.');
$memory->failWrite = false;
$forgedScope = $scope; $forgedScope['customerId'] = 999;
$mapped = $service->postGenerate(req($forgedScope), new EstimateTestResponse());
check($mapped->customerId === 5, 'Client customer overrides must not affect estimate generation.');
$mappedDraft = $service->postInvoiceDraft(req(array('estimateId' => $mapped->estimateId, 'revision' => 1, 'customerId' => 6)), new EstimateTestResponse());
check($mappedDraft->input->profileId === 5, 'Invoice draft customer must come from Billing Settings, ignoring browser overrides.');
$service->testTracker->settings->customerId = 6;
$staleTransaction = (object) array('billingEstimateId' => $mapped->estimateId, 'billingEstimateRevision' => $mappedDraft->estimate->revision, 'profileId' => 5, 'taxid' => 0);
$blocked = false;
try { $service->claimInvoice($staleTransaction, new EstimateTestResponse()); } catch (InvalidArgumentException $error) { $blocked = true; }
check($blocked, 'An open invoice must not use a customer superseded in Billing Settings.');
$remapped = $service->postInvoiceDraft(req(array('estimateId' => $mapped->estimateId, 'revision' => $mappedDraft->estimate->revision)), new EstimateTestResponse());
check($remapped->input->profileId === 6 && $remapped->estimate->customerName === 'New Mapped Customer', 'Reopening the invoice must adopt the current customer mapping.');
$service->testTracker->settings->customerId = 0; $response = new EstimateTestResponse();
check($service->postGenerate(req($scope), $response) === null && strpos($response->error, 'Billing Settings') !== false, 'An unmapped project must prompt for Billing Settings.');
check($service->postInvoiceDraft(req(array('estimateId' => $mapped->estimateId, 'revision' => $remapped->estimate->revision)), new EstimateTestResponse()) === null, 'Missing customer configuration must also block invoicing.');
$service->testTracker->settings->customerId = 999;
check($service->postGenerate(req($scope), new EstimateTestResponse()) === null, 'An unavailable mapped profile must block generation.');
$service->testTracker->settings->customerId = 5;
$currency = (object) array('decimalPlaces' => 2);
$timeRows = array((object) array('logId' => 1, 'taskId' => 1, 'taskSubject' => 'Consulting', 'workDate' => '2026-12-01', 'taskType' => 'Support', 'durationInMinutes' => 1433));
$timeSettings = (object) array('rates' => array((object) array('taskType' => 'Support', 'productId' => 11, 'productName' => 'Consulting', 'price' => 1000, 'unit' => 'hour')));
$timeEstimate = (object) array('estimateId' => 2, 'startDate' => '2026-01-01', 'endDate' => '2026-12-15', 'snapshot' => \task_billing_estimates\EstimateCalculator::calculate($timeRows, $timeSettings, $currency));
$timeItems = \task_billing_estimates\EstimateCalculator::invoiceItems($timeEstimate);
check(abs($timeItems[0]->qty - 1433 / 60) < .0000000001 && $timeItems[0]->price === 1000.0 && $timeItems[0]->uom === 'Hourly', '1433 minutes must invoice as 23.883333... hours at the 1000 hourly rate.');
check($timeItems[0]->total == 23883.33 && round($timeItems[0]->qty * $timeItems[0]->price, 2) == $timeItems[0]->total, 'Hourly total equals Qty x Price, rounded to currency precision.');
$timeSettings->rates[0]->unit = 'minute'; $timeSettings->rates[0]->price = 2.5;
$timeEstimate->snapshot = \task_billing_estimates\EstimateCalculator::calculate($timeRows, $timeSettings, $currency);
$minuteItems = \task_billing_estimates\EstimateCalculator::invoiceItems($timeEstimate);
check($minuteItems[0]->qty === 1433 && $minuteItems[0]->uom === 'Minutes' && $minuteItems[0]->price === 2.5 && $minuteItems[0]->total == 3582.5, 'Minute billing must not convert its quantity to hours.');
$rows = array((object) array('logId' => 1, 'taskId' => 1, 'taskSubject' => 'Tiny', 'workDate' => '2026-12-01', 'taskType' => 'Support', 'durationInMinutes' => 1));
$settings = (object) array('rates' => array((object) array('taskType' => 'Support', 'productId' => 11, 'productName' => 'Work', 'price' => 0, 'unit' => 'minute')));
$zero = \task_billing_estimates\EstimateCalculator::calculate($rows, $settings, $currency);
check($zero->subtotal == 0 && $zero->unpricedMinutes === 0, 'Explicit free work is mapped, not unpriced.');
$settings->rates[0]->price = 1.005;
check(\task_billing_estimates\EstimateCalculator::calculate($rows, $settings, $currency)->subtotal === 1.01, 'Currency rounding is half-up per task-type line.');
$currency->decimalPlaces = 3;
check(\task_billing_estimates\EstimateCalculator::calculate($rows, $settings, $currency)->subtotal === 1.005, 'Configured currency precision must be preserved.');
$service->testTracker->settings->currencyCode = 'XXX';
check($service->postGenerate(req($scope), new EstimateTestResponse()) === null, 'Inactive billing currencies must fail.');
check(!SOSSData::Query('task_billing_estimate_temp', 'estimateId:1')->success, 'Generic CRUD must not read draft snapshots.');
check(!SOSSData::Query('task_billing_project_mutex', 'projectId:7')->success, 'Generic CRUD must not bypass the project mutex.');
// Separate drafts and popup sessions must share one project/date/type reservation.
$fixtures = $memory->rows; $memory = new EstimateMemoryStore();
foreach (array('profile', 'products', 'tax_master') as $namespace) { $memory->rows[$namespace] = $fixtures[$namespace]; }
$property->setValue(null, array(DATASTORE_DOMAIN => $memory)); $service = new EstimateTestService();
function generateScope($service, $scope) { return $service->postGenerate(req($scope), new EstimateTestResponse()); }
function prepareClaim($service, $estimate) {
    $draft = $service->postInvoiceDraft(req(array('estimateId' => $estimate->estimateId, 'revision' => $estimate->revision)), new EstimateTestResponse());
    if (!$draft) { throw new RuntimeException('Could not prepare fixture invoice.'); }
    return (object) array('billingEstimateId' => $estimate->estimateId, 'billingEstimateRevision' => $draft->estimate->revision, 'profileId' => 5, 'taxid' => 0);
}
$first = generateScope($service, $scope); $second = generateScope($service, $scope);
$firstInput = prepareClaim($service, $first); $secondInput = prepareClaim($service, $second);
$firstClaim = $service->claimInvoice($firstInput, new EstimateTestResponse());
$blocked = false; try { $service->claimInvoice($secondInput, new EstimateTestResponse()); } catch (Exception $error) { $blocked = true; }
check($blocked && $memory->rows['task_billing_estimate_temp'][$second->estimateId]->status === 'draft', 'Only one of two different drafts may reserve overlapping billing.');
check(generateScope($service, $scope) === null, 'An in-progress all-types claim blocks new all-types estimates.');
check($service->postGenerate(req(array('estimateId' => $second->estimateId, 'revision' => $secondInput->billingEstimateRevision)), new EstimateTestResponse()) === null, 'An overlapping existing draft cannot regenerate.');
check($service->postInvoiceDraft(req(array('estimateId' => $second->estimateId, 'revision' => $secondInput->billingEstimateRevision)), new EstimateTestResponse()) === null, 'An overlapping existing draft cannot open another invoice.');
foreach (array('Development', 'Support', 'No logged work') as $type) {
    $candidate = $scope; $candidate['taskType'] = $type;
    check(generateScope($service, $candidate) === null, 'All-types reservation must block every task type: ' . $type);
}
foreach (array(array('2026-11-01','2026-12-01'), array('2026-12-31','2027-01-31'), array('2026-12-15','2027-01-01'), array('2026-01-01','2027-01-01')) as $range) {
    $candidate = $scope; $candidate['startDate'] = $range[0]; $candidate['endDate'] = $range[1];
    check(generateScope($service, $candidate) === null, 'Inclusive/partial/containing overlaps must be blocked.');
}
$candidate = $scope; $candidate['startDate'] = '2027-01-01'; $candidate['endDate'] = '2027-01-31';
check(generateScope($service, $candidate) !== null, 'Adjacent non-overlapping dates remain available.');
$candidate = $scope; $candidate['projectId'] = 8;
check(generateScope($service, $candidate) !== null, 'A different project has its own reservation.');
$service->finishInvoice($firstClaim, 2001);
$memory->rows['orderheader'][1] = (object) array('invoiceNo' => 2001, 'billingEstimateId' => $first->estimateId, 'profileId' => 5, 'currencycode' => 'USD', 'status' => 'new');
$blocked = false; try { $service->invoiceCancelled(2001); } catch (Exception $error) { $blocked = true; }
check($blocked && generateScope($service, $scope) === null, 'An active invoice cannot be unlocked by a cancellation request or browser event.');
$memory->rows['orderheader'][1]->status = 'cancelled';
$replacement = generateScope($service, $scope);
check($replacement && $replacement->estimateId !== $first->estimateId, 'Persisted cancellation reconciles a missed cancellation hook and permits a new estimate.');
check($memory->rows['task_billing_estimate_temp'][$first->estimateId]->invoiceNo === 2001 && $memory->rows['task_billing_estimate_temp'][$first->estimateId]->status === 'cancelled', 'Reconciliation preserves the old estimate and invoice reference.');
$singleScope = $scope; $singleScope['taskType'] = 'Development';
$single = generateScope($service, $singleScope); $singleInput = prepareClaim($service, $single);
$singleClaim = $service->claimInvoice($singleInput, new EstimateTestResponse());
check(generateScope($service, $singleScope) === null && generateScope($service, $scope) === null, 'A single-type reservation blocks the same type and an all-types request.');
$otherScope = $scope; $otherScope['taskType'] = 'Support';
$other = generateScope($service, $otherScope);
check($other && count($other->snapshot->lines) === 1, 'Another task type remains independently billable.');
$otherInput = prepareClaim($service, $other); $otherClaim = $service->claimInvoice($otherInput, new EstimateTestResponse());
check($otherClaim->status === 'invoicing', 'Different task types may be invoiced over the same dates.');
$memory->rows['orderheader'][2] = (object) array('invoiceNo' => 2002, 'billingEstimateId' => $single->estimateId, 'profileId' => 5, 'currencycode' => 'USD', 'status' => 'new');
$response = new EstimateTestResponse();
check($service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2001)), $response) === null && $response->error, 'Completion must reject a foreign invoice.');
check($service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2002)), new EstimateTestResponse()) === null, 'Incomplete persisted invoices cannot complete the estimate.');
$memory->rows['orderdetails'][1] = (object) array('invoiceNo' => 2002, 'itemid' => 11);
$memory->rows['orderheader'][2]->profileId = 6;
check($service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2002)), new EstimateTestResponse()) === null, 'Completion must validate the saved invoice customer.');
$memory->rows['orderheader'][2]->profileId = 5; $memory->rows['orderheader'][2]->currencycode = 'LKR';
check($service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2002)), new EstimateTestResponse()) === null, 'Completion must validate the saved invoice currency.');
$memory->rows['orderheader'][2]->currencycode = 'USD';
$completed = $service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2002)), new EstimateTestResponse());
check($completed && $completed->status === 'invoiced' && $completed->invoiceNo === 2002, 'The completion event records the verified invoice ID.');
$replayed = $service->postCompleteInvoice(req(array('estimateId' => $single->estimateId, 'invoiceNo' => 2002)), new EstimateTestResponse());
check($replayed && $replayed->revision === $completed->revision, 'Repeated popup completion is idempotent.');
$memory->rows['orderheader'][2]->status = 'cancelled'; $service->invoiceCancelled(2002);
check(generateScope($service, $singleScope) !== null && generateScope($service, $otherScope) === null, 'Cancelling one type leaves another type reservation intact.');
// A contended mutex must not persist work using a stale availability check.
$candidate = $scope; $candidate['projectId'] = 9;
$fresh = generateScope($service, $candidate); $freshInput = prepareClaim($service, $fresh);
$memory->failGuardOnce = true; $before = serialize($memory->rows);
$blocked = false; try { $service->claimInvoice($freshInput, new EstimateTestResponse()); } catch (Exception $error) { $blocked = true; }
check($blocked && serialize($memory->rows) === $before, 'Losing the project mutex rolls back the invoice reservation.');
$memory->failGuardOnce = true;
check(generateScope($service, $candidate) === null && serialize($memory->rows) === $before, 'Losing the project mutex cannot save a new draft.');
$freshClaim = $service->claimInvoice($freshInput, new EstimateTestResponse());
$released = $service->releaseInvoice($freshClaim);
check($released->status === 'draft' && generateScope($service, $candidate) !== null, 'A known failed header insert releases its reservation.');
echo "Passed $checks billing estimate checks.\n";
