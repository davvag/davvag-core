<?php
require_once(__DIR__ . "/../mysqlConnector.php");

$failures = 0;
function checkSqlType($condition, $message)
{
    global $failures;
    if (!$condition) {
        $failures++;
        echo "FAIL: " . $message . PHP_EOL;
    }
}

$reflection = new ReflectionClass("mysqlConnector");
$convertSqlType = $reflection->getMethod("convertSQLtype");
if (PHP_VERSION_ID < 80100) {
    $convertSqlType->setAccessible(true);
}
$connector = $reflection->newInstanceWithoutConstructor();

$getValueToObject = $reflection->getMethod("getValueToObject");
if (PHP_VERSION_ID < 80100) {
    $getValueToObject->setAccessible(true);
}
$stringField = (object)array("dataType" => "java.lang.String");
$previousErrorReporting = error_reporting(E_ALL);
set_error_handler(function ($severity, $message, $file, $line) {
    throw new ErrorException($message, 0, $severity, $file, $line);
});
try {
    foreach (array(null, "", "0", "Shop profile", "Caf\xC3\xA9 \xF0\x9F\x9B\x8D") as $value) {
        checkSqlType(
            $getValueToObject->invoke($connector, $stringField, $value) === $value,
            "nullable string mapping preserves null, empty, ASCII and UTF-8 values without warnings"
        );
    }
} finally {
    restore_error_handler();
    error_reporting($previousErrorReporting);
}

foreach (array("float", "double", "short", "long", "java.util.Date", "boolean") as $dataType) {
    $sqlType = $convertSqlType->invoke(
        $connector,
        $dataType,
        50,
        true,
        false,
        "10,2",
        "",
        "true"
    );
    checkSqlType(
        strpos($sqlType, "NULL DEFAULT 'true'") !== false,
        $dataType . " defaults have valid SQL whitespace"
    );
    checkSqlType(
        strpos($sqlType, "NULLDEFAULT") === false,
        $dataType . " defaults never concatenate NULL and DEFAULT"
    );
}

$defaultDouble = $convertSqlType->invoke($connector, "double", 0, true, false, null, "", null);
$defaultDecimal = $convertSqlType->invoke($connector, "decimal", 0, true, false, "", "", null);
$configuredDouble = $convertSqlType->invoke($connector, "double", 0, true, false, "8,2", "", null);
$invalidPrecision = $convertSqlType->invoke($connector, "decimal", 0, true, false, "invalid", "", null);
checkSqlType(strpos($defaultDouble, "DECIMAL(10,2)") === 0, "double defaults to DECIMAL(10,2) when decimalPoints is absent");
checkSqlType(strpos($defaultDecimal, "DECIMAL(10,2)") === 0, "decimal defaults to DECIMAL(10,2) when decimalPoints is blank");
checkSqlType(strpos($configuredDouble, "DECIMAL(8,2)") === 0, "double honors the configured decimalPoints annotation");
checkSqlType(strpos($invalidPrecision, "DECIMAL(10,2)") === 0, "invalid decimalPoints safely falls back to DECIMAL(10,2)");

$decimalColumnNeedsAlter = $reflection->getMethod("decimalColumnNeedsAlter");
if (PHP_VERSION_ID < 80100) {
    $decimalColumnNeedsAlter->setAccessible(true);
}
checkSqlType($decimalColumnNeedsAlter->invoke($connector, "double", "decimal(10,0)", "8,2") === true, "rounded legacy double columns are marked for precision alteration");
checkSqlType($decimalColumnNeedsAlter->invoke($connector, "double", "decimal(8,2)", "8,2") === false, "matching decimal columns are not altered repeatedly");

foreach (array(0 => 'TEXT', 65535 => 'TEXT', 65536 => 'MEDIUMTEXT', 1000000 => 'MEDIUMTEXT', 16777216 => 'LONGTEXT') as $size => $expectedType) {
    checkSqlType(strpos($convertSqlType->invoke($connector, 'object', $size, true, false, null, '', null), $expectedType . ' ') === 0, 'object maxLen chooses sufficient text capacity');
}
$widen = $reflection->getMethod('objectColumnNeedsWiden');
checkSqlType($widen->invoke($connector, 'text', 1000000), 'undersized JSON columns are widened');
checkSqlType(!$widen->invoke($connector, 'longtext', 1000000), 'existing larger JSON columns are preserved');

if ($failures === 0) {
    echo "mysqlConnector SQL type tests passed." . PHP_EOL;
}
exit($failures ? 1 : 0);
?>
