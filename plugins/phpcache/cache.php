<?php
// a function to receive an write some data into a file
//require_once (dirname(__FILE__) . "/../../configloader.php");

class CacheData{
    /** Tenant-wide cache for server-owned data shared across authenticated callers. */
    public static function getSharedObject($key, $scope, $ttl = 3600){
        $path = self::sharedObjectPath($key, $scope);
        clearstatcache(true, $path);
        if (!is_file($path)) return null;
        if (time() - filemtime($path) >= max(1, (int)$ttl)) {
            @unlink($path);
            return null;
        }
        $json = @file_get_contents($path);
        return $json === false ? null : json_decode($json, true);
    }

    public static function setSharedObject($key, $scope, $value){
        $path = self::sharedObjectPath($key, $scope);
        $dir = dirname($path);
        if (!is_dir($dir) && !@mkdir($dir, 0770, true) && !is_dir($dir)) return false;
        $json = json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($json === false) return false;
        $tmp = @tempnam($dir, ".cache-");
        if ($tmp === false) return false;
        $saved = @file_put_contents($tmp, $json, LOCK_EX) === strlen($json) && @rename($tmp, $path);
        if (!$saved) @unlink($tmp);
        return $saved;
    }

    public static function deleteSharedObject($key, $scope){
        $path = self::sharedObjectPath($key, $scope);
        clearstatcache(true, $path);
        return !is_file($path) || @unlink($path);
    }

    private static function sharedObjectPath($key, $scope){
        // Include the resource root so separate tenants cannot share cached histories.
        $tenant = DATASTORE_DOMAIN . "|" . (defined("TENANT_RESOURCE_LOCATION") ? TENANT_RESOURCE_LOCATION : "");
        return rtrim(MEDIA_FOLDER, "\\/") . "/cache/" . hash("sha256", $tenant)
            . "/shared/" . hash("sha256", $scope) . "/" . hash("sha256", $key) . ".chr";
    }

    public static function getObjects($lastVersionId,$className){
        
        $tenantId = DATASTORE_DOMAIN;
        $path = MEDIA_FOLDER . "/cache/".  DATASTORE_DOMAIN ."/".CacheData::getUID(). "/".$className;
            
        if (!file_exists($path))
              mkdir($path, 0777, true);

        //$path=$tenantId
        $path=$path."/".$lastVersionId.".chr";
        if (file_exists($path)){
            $timedif = (time() - filemtime($path));
            if ($timedif < 3600*1) {
                $f = fopen($path, 'r');
                $buffer = '';
                while(!feof($f)) {
                    $buffer .= fread($f, 2048);
                }
                fclose($f);
                return json_decode($buffer);
            }else{
                unlink($path);
                return null;
            }
        }else{
            return null;
        }
    }

    public static function getObjects_fullcache($lastVersionId,$className){
        
        $tenantId = DATASTORE_DOMAIN;
        $path = MEDIA_FOLDER . "/cache/".  DATASTORE_DOMAIN."/".CacheData::getUID() . "/".$className;
            
        if (!file_exists($path))
              mkdir($path, 0777, true);

        //$path=$tenantId
        $path=$path."/".$lastVersionId.".chr";
        if (file_exists($path)){
           
                $f = fopen($path, 'r');
                $buffer = '';
                while(!feof($f)) {
                    $buffer .= fread($f, 2048);
                }
                fclose($f);
                return json_decode($buffer);
            
            }else{
            return null;
        }    
    }

    public static function clearObjects($className){
        if($className==""){
            return;
        }
        $path = MEDIA_FOLDER . "/cache/".  DATASTORE_DOMAIN."/".CacheData::getUID() . "/$className";
        if (file_exists($path)){
            array_map('unlink', glob("$path/*.*"));
            rmdir($path);
        }
    }
    public static function setObjects($lastVersionId,$className, $saveObj){
        
        $tenantId = $_SERVER["HTTP_HOST"];
        $path = MEDIA_FOLDER . "/cache/".  DATASTORE_DOMAIN ."/".CacheData::getUID(). "/$className";
            
        if (!file_exists($path))
              mkdir($path, 0777, true);

        //$path=$tenantId
        $string=json_encode($saveObj);
        $path=$path."/".$lastVersionId.".chr";
        $f = fopen($path, 'w');
        fwrite ($f, $string, strlen($string));
        fclose($f);
        
    }

    public static function getUID(){
        if (class_exists('Auth')) {
            $user=Auth::Autendicate();
            if(isset($user)){
                return $user->userid;
            }
        }else{
            return "global";
        }
    }
}


?>
