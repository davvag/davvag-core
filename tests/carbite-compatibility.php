<?php
/** Run with: php tests/carbite-compatibility.php */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

error_reporting(E_ALL);
set_error_handler(function ($severity, $message, $file, $line) {
    throw new ErrorException($message, 0, $severity, $file, $line);
});

// getallheaders() is supplied by the web server in production.
if (!function_exists('getallheaders')) {
    function getallheaders() {
        return array('X-Carbite-Test' => 'fixture');
    }
}

require_once __DIR__ . '/../components/carbite.php';

$checks = 0;
function checkCarbite($condition, $message) {
    global $checks;
    if (!$condition) {
        throw new RuntimeException($message);
    }
    $checks++;
}

$_GET = array('search' => 'shop', 'page' => '2');
$params = (object)array('app' => 'stelup_shop');
$request = new CReq($params, 'GET', '/apps/@app');
checkCarbite($request->method === 'GET', 'Request method is preserved');
checkCarbite($request->template === '/apps/@app', 'Route template is preserved');
checkCarbite($request->Params() === $params, 'Route parameters are preserved');
checkCarbite($request->Query()->search === 'shop', 'Query parameters remain accessible as properties');
checkCarbite($request->Query()->page === '2', 'Query values retain their types');
checkCarbite((array)$request->Headers() === getallheaders(), 'Request headers remain accessible as properties');

$response = new CRes();
checkCarbite($response->Get() === null, 'An unset response has no body');
checkCarbite($response->GetError() === null, 'An unset response has no error');
checkCarbite($response->GetContentType() === null, 'An unset content type has no value');
$body = (object)array('message' => 'Shop loaded');
$response->Set($body);
checkCarbite($response->Get() === $body, 'Response body is preserved');
$response->SetContentType('application/json');
checkCarbite($response->GetContentType() === 'application/json', 'Response content type is preserved');
$response->SetError('Example error');
checkCarbite($response->GetError() === 'Example error', 'Response errors are preserved');
$response->SetJSON($body, false);
checkCarbite($response->Get()->success === false && $response->Get()->result === $body, 'JSON response envelope is preserved');

// Exercise request construction, response setters and header output together.
Carbite::$m = 'GET';
Carbite::$p = '/apps/@app';
ob_start();
try {
    $result = Carbite::call(function ($req, $res) {
        $res->SetJSON(array('app' => $req->Params()->app));
    }, $params);
    $output = ob_get_contents();
} finally {
    ob_end_clean();
}
checkCarbite($output === '{"success":true,"result":{"app":"stelup_shop"}}', 'Route output contains only the expected JSON');
checkCarbite($result->Get()->success === true, 'Route returns its response object');
checkCarbite(!headers_sent(), 'No diagnostic output prevents response headers');

restore_error_handler();
echo "PASS: $checks Carbite compatibility checks on PHP " . PHP_VERSION . PHP_EOL;
