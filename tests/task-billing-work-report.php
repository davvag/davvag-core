<?php
/** Offline PDF export regression checks. Never reads or writes live billing records. */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/task-billing-estimates.php';

class ReportTestService extends EstimateTestService {
    public $reportedEstimate; public $reportedHeader;
    protected function reportSupplier() {
        return (object) array('id' => 131, 'name' => 'Example Studio', 'address' => '10 Studio Lane',
            'city' => 'Colombo', 'country' => 'Sri Lanka', 'email' => 'billing@example.test', 'contactno' => '+94 11 555 0100');
    }
    protected function renderWorkReport($estimate, $header) {
        $this->reportedEstimate = unserialize(serialize($estimate)); $this->reportedHeader = clone $header;
        return "%PDF-1.4\nOffline test";
    }
}
$checks = 0; $memory = new EstimateMemoryStore();
$memory->rows['profile'][1] = (object) array('id' => 5, 'name' => 'Original Customer', 'address' => '42 Customer Road', 'email' => 'client@example.test');
$property->setValue(null, array(DATASTORE_DOMAIN => $memory));
$service = new ReportTestService();
$service->testTracker->rows[0]->comments = "Implemented export & pagination.\nVerified <script>alert(1)</script> is plain text.";
$service->testTracker->rows[0]->profileName = 'Alex Example';
$service->testTracker->rows[0]->profileId = 23;
$service->testTracker->rows[0]->startDate = '2026-12-01 09:00:00';
$service->testTracker->rows[0]->endDate = '2026-12-01 10:01:00';
$service->testTracker->rows[0]->startTime = '09:00';
$service->testTracker->rows[0]->endTime = '10:01';
$saved = $service->postGenerate(req($scope), new EstimateTestResponse());
check($saved && $saved->snapshot->detailVersion === 2, 'New snapshots must identify saved work detail support.');
$savedNote = $saved->snapshot->workLogs[0]->comments;
check($saved->snapshot->workLogs[0]->profileName === 'Alex Example' && $saved->snapshot->workLogs[0]->startTime === '09:00', 'Save staff and times from the authorized raw report.');
check($saved->snapshot->customer->address === '42 Customer Road', 'Save the billing customer header with the snapshot.');
$input = array('estimateId' => $saved->estimateId, 'revision' => $saved->revision, 'projectId' => 999, 'customerId' => 999, 'total' => 0);
$before = $memory->writes;
$download = $service->postWorkReport(req($input), new EstimateTestResponse());
check($download && $download->mime === 'application/pdf' && $download->filename === 'work-report-estimate-1.pdf', 'Export must return a named PDF download.');
check(strpos(base64_decode($download->content), '%PDF-') === 0, 'Export content must be base64 encoded PDF bytes.');
check($memory->writes === $before, 'Downloading a draft must not change its revision, reserve work, or create an invoice.');
check($service->reportedHeader->supplier_name === 'Example Studio' && $service->reportedHeader->address === '42 Customer Road', 'Draft header must use the invoice supplier and saved customer.');
check($service->reportedEstimate->projectId === 7 && $service->reportedEstimate->snapshot->subtotal === 119.17, 'Browser project and amount overrides must be ignored.');
$service->testTracker->rows = array(); $service->testTracker->reportFails = true;
$service->testTracker->settings->rates = array(); $service->testTracker->settings->customerId = 999;
$memory->rows['profile'][1]->name = 'Changed Customer';
$download = $service->postWorkReport(req($input), new EstimateTestResponse());
check($download && $service->reportedEstimate->snapshot->workLogs[0]->comments === $savedNote, 'Export must not reload current work logs or settings.');
check($service->reportedHeader->name === 'Original Customer', 'Editing a profile must not rewrite a new saved customer snapshot.');
$response = new EstimateTestResponse();
check($service->postWorkReport(req(array('estimateId' => 1, 'revision' => 0)), $response) === null && strpos($response->error, 'Reload') !== false, 'Stale report requests must require a reload.');
check($service->postWorkReport(req(array('estimateId' => array(1), 'revision' => 1)), new EstimateTestResponse()) === null, 'Malformed IDs must fail safely.');
check($service->postWorkReport(req(array('estimateId' => 1)), new EstimateTestResponse()) === null, 'A report must target the opened revision.');
$service->testTracker->allowed = false;
check($service->postWorkReport(req($input), new EstimateTestResponse()) === null, 'Export must recheck project access.');
$service->testTracker->allowed = true;
$stored = $memory->rows['task_billing_estimate_temp'][1]; $stored->status = 'invoiced'; $stored->invoiceNo = 101;
$invoice = (object) array('invoiceNo' => 101, 'billingEstimateId' => 1, 'profileId' => 5, 'name' => 'Invoice Customer',
    'address' => 'Historic invoice address', 'supplier_name' => 'Historic Supplier', 'supplier_email' => 'historic@example.test',
    'currencycode' => 'USD', 'status' => 'new', 'invoiceDate' => '2026-12-10', 'taxamount' => 11.92, 'discount' => 0, 'total' => 131.09);
$memory->rows['orderheader'][1] = $invoice;
check($service->postWorkReport(req($input), new EstimateTestResponse()) !== null && $service->reportedHeader->name === 'Invoice Customer'
    && $service->reportedHeader->supplier_name === 'Historic Supplier', 'Linked report must use the exact persisted invoice customer and supplier.');
$invoice->billingEstimateId = 999;
check($service->postWorkReport(req($input), new EstimateTestResponse()) === null, 'A mismatched invoice link must not disclose its header.');
$invoice->billingEstimateId = 1; $invoice->currencycode = 'LKR';
check($service->postWorkReport(req($input), new EstimateTestResponse()) === null, 'A mismatched invoice currency must fail.');
$invoice->currencycode = 'USD'; $invoice->profileId = 999;
check($service->postWorkReport(req($input), new EstimateTestResponse()) === null, 'A mismatched invoice customer must fail.');
$invoice->profileId = 5;
unset($memory->rows['orderheader'][1]);
check($service->postWorkReport(req($input), new EstimateTestResponse()) === null, 'Missing linked invoices must not silently use the current header.');
$memory->rows['orderheader'][1] = $invoice;
$html = \task_billing_estimates\EstimateWorkReportPdf::introduction($saved, $invoice);
$detail = \task_billing_estimates\EstimateWorkReportPdf::logHtml($saved->snapshot->workLogs[0]);
check(strpos($detail, '<script>') === false && strpos($detail, '&lt;script&gt;') !== false && strpos($detail, '<br') !== false, 'Notes must escape markup and preserve line breaks.');
check(strpos($detail, 'Alex Example') !== false && strpos($detail, '61 minutes') !== false, 'Details must show staff and exact saved minutes.');
check(strpos($html, '119.17') !== false && strpos($html, 'Draft estimate') !== false, 'Draft report must preserve the exact saved subtotal and identify its status.');
$saved->invoiceNo = 101; $saved->status = 'invoiced';
$html = \task_billing_estimates\EstimateWorkReportPdf::introduction($saved, $invoice);
check(strpos($html, 'Invoice #101') !== false && strpos($html, '131.09') !== false && strpos($html, '11.92') !== false, 'Linked report must show invoice reference, tax and total separately from work subtotal.');
$legacy = unserialize(serialize($saved)); unset($legacy->snapshot->detailVersion);
$html = \task_billing_estimates\EstimateWorkReportPdf::introduction($legacy, $invoice);
check(strpos($html, 'older snapshot') !== false, 'Older snapshots must state that detailed fields were not saved.');
$legacy->status = 'cancelled';
check(strpos(\task_billing_estimates\EstimateWorkReportPdf::introduction($legacy, $invoice), 'Cancelled invoice') !== false, 'Cancelled invoices must not be presented as active billing.');
$partial = unserialize(serialize($saved)); $partial->status = 'draft'; $partial->invoiceNo = 0;
$partial->snapshot->unpricedMinutes = 61; $partial->snapshot->lines[0]->amount = null;
$partial->snapshot->warnings = array('Development: no billing product/rate configured (61 minutes).');
$html = \task_billing_estimates\EstimateWorkReportPdf::introduction($partial, $invoice);
check(strpos($html, 'Unpriced') !== false && strpos($html, 'Priced subtotal') !== false, 'Partial exports must distinguish unpriced work from free work.');

if (in_array('--render', $argv, true)) {
    $folder = $framework . '/tmp/pdfs/task-billing-work-report';
    if (!is_dir($folder)) { mkdir($folder, 0700, true); }
    check(extension_loaded('gd'), 'Render checks require PHP GD for the invoice supplier logo.');
    $logoFolder = MEDIA_FOLDER . '/' . DATASTORE_DOMAIN . '/profile';
    if (!is_dir($logoFolder)) { mkdir($logoFolder, 0700, true); }
    $logoPath = $logoFolder . '/991';
    $logo = imagecreatetruecolor(240, 90);
    imagefill($logo, 0, 0, imagecolorallocate($logo, 238, 242, 248));
    imagestring($logo, 5, 25, 25, 'EXAMPLE', imagecolorallocate($logo, 30, 55, 90));
    imagestring($logo, 3, 25, 48, 'STUDIO', imagecolorallocate($logo, 30, 55, 90));
    imagepng($logo, $logoPath); $logo = null;
    $invoice->supplier_profileId = 991;
    file_put_contents($folder . '/short.pdf', \task_billing_estimates\EstimateWorkReportPdf::render($saved, $invoice));
    $long = unserialize(serialize($saved)); $long->snapshot->workLogs = array();
    for ($i = 1; $i <= 32; $i++) {
        $log = clone $saved->snapshot->workLogs[0]; $log->logId = $i; $log->taskId = $i;
        $log->taskSubject = 'Work item ' . $i . ': detailed implementation and verification';
        $log->comments = $i === 3 ? str_repeat("Long note: implemented and checked the requested changes, reviewed the output, and documented the result.\n", 85)
            : "Implemented the requested work for item $i.\nTested the saved billing period and documented the result. Entry end $i.";
        $long->snapshot->workLogs[] = $log;
    }
    $long->snapshot->totalMinutes = 32 * 61; $long->snapshot->logCount = 32;
    $long->snapshot->lines = array((object) array('taskType' => 'Development', 'productId' => 11, 'productName' => 'Development service',
        'minutes' => 32 * 61, 'price' => 100, 'unit' => 'hour', 'amount' => 3253.33));
    $long->snapshot->subtotal = 3253.33;
    $longInvoice = clone $invoice; $longInvoice->taxamount = 325.33; $longInvoice->total = 3578.66;
    file_put_contents($folder . '/long.pdf', \task_billing_estimates\EstimateWorkReportPdf::render($long, $longInvoice));
    file_put_contents($folder . '/legacy-cancelled.pdf', \task_billing_estimates\EstimateWorkReportPdf::render($legacy, $invoice));
    file_put_contents($folder . '/partial.pdf', \task_billing_estimates\EstimateWorkReportPdf::render($partial, $invoice));
    $empty = unserialize(serialize($saved)); $empty->status = 'draft'; $empty->invoiceNo = 0;
    $empty->snapshot->lines = array(); $empty->snapshot->workLogs = array(); $empty->snapshot->subtotal = 0;
    $empty->snapshot->totalMinutes = 0; $empty->snapshot->logCount = 0;
    file_put_contents($folder . '/empty.pdf', \task_billing_estimates\EstimateWorkReportPdf::render($empty, $invoice));
    check(is_file($folder . '/long.pdf'), 'Actual mPDF rendering must succeed.');
    unlink($logoPath);
    echo "Rendered report fixtures in $folder.\n";
}
echo "Passed $checks work report checks.\n";
