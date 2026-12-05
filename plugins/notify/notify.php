<?php
    require_once __DIR__."/vendor/autoload.php";
    //PHPMailer();
    class Notify{
      private static $emailconfig;
      private static $globals;
      /** Queue mode: true means committed for processing, never sent/delivered. Debug is ignored. */
      public static function sendEmailMessage($name,$email,$className,$data,$debug=0){
          if(!is_string($className)||!preg_match('/^[A-Za-z0-9_-]+$/D',$className)||!is_string($email)||!filter_var($email,FILTER_VALIDATE_EMAIL)||preg_match('/[\r\n]/',(string)$name))return false;
          $rollout=TENANT_RESOURCE_LOCATION.'/global/config/notification-rollout.json';
          if(is_file($rollout)){
              $mode=json_decode(file_get_contents($rollout),true);
              if(!is_array($mode)||!in_array($mode['mode']??null,['legacy','queue'],true))return false;
              if($mode['mode']==='queue'){
                  try{
                      $app=TENANT_RESOURCE_LOCATION.'/apps/davvag-notifcation/lib/bootstrap.php';
                      if(!is_file($app))return false;
                      require_once $app;
                      require_once PLUGIN_PATH.'/sossdata/SOSSData.php';
                      return \davvag_notification\Legacy::enqueue($name,$email,$className,$data);
                  }catch(\Throwable $error){return false;}
              }
          }
          if(!isset(self::$emailconfig)){
              if(file_exists(TENANT_RESOURCE_LOCATION."/global/config/emailsmtp.conf")){
                //echo "im in";
                  $config=file_get_contents(TENANT_RESOURCE_LOCATION."/global/config/emailsmtp.conf");
                  self::$emailconfig=json_decode($config);
                  self::$globals=file_exists(TENANT_RESOURCE_LOCATION."/global/config/globals.conf")?json_decode(file_get_contents(TENANT_RESOURCE_LOCATION."/global/config/globals.conf")):new stdClass();
                  
              }else{
                  return false;
              }
          }
    
          if(file_exists(TENANT_RESOURCE_LOCATION."/global/templetes/email/".$className.".tmp")){
            //echo "im in";
            $config=file_get_contents(TENANT_RESOURCE_LOCATION."/global/templetes/email/".$className.".tmp");
            foreach (self::$globals as $propertyToSet => $value) {
              $config=str_replace("@".$propertyToSet,$value,$config);
            }
            
            foreach ($data as $propertyToSet => $value) {
              try{
              if(!is_object($value))
              $config=str_replace("@".$propertyToSet,(string)$value,$config);
              }catch(Exception $Ex){}
            }
    
            $config=str_replace("@name",$name,$config);
            $config=str_replace("@email",$email,$config);
            $subject=self::getValue("subject",$config);
            $body=self::getValue("body",$config);
            $mail = new PHPMailer\PHPMailer\PHPMailer();
           //echo self::$emailconfig->username."-".self::$emailconfig->host."-".self::$emailconfig->port."-".self::$emailconfig->password."-";
            $mail->IsSMTP(); // set mailer to use SMTP
            $mail->SMTPDebug  = 0;
            $mail->CharSet = 'UTF-8';
            $mail->Host = self::$emailconfig->host; // specify main and backup server
            $mail->SMTPAuth = true; // turn on SMTP authentication
            $mail->Port =self::$emailconfig->port;
            $mail->Username = self::$emailconfig->username;
            $mail->Password = self::$emailconfig->password;
            $mail->SMTPSecure = 'tls';  
    
            $mail->From = self::$emailconfig->username;
            $mail->FromName = self::$emailconfig->companyname;
            $mail->Subject  = $subject;
            $mail->IsHTML(true); 
            $mail->addAddress($email, $name);
            $mail->Body = $body;
            try{return $mail->Send();}catch(\Throwable $error){return false;}
          }
          return false;
      }
      /** Called before reset-token rotation in queue mode; unknown accounts use the same bounded policy. */
      public static function allowSecurityRequest($email){
          $file=TENANT_RESOURCE_LOCATION.'/global/config/notification-rollout.json';
          if(!is_file($file))return true;$mode=json_decode(file_get_contents($file),true);
          if(($mode['mode']??'')==='legacy')return true;
          if(($mode['mode']??'')!=='queue')return false;
          try{require_once TENANT_RESOURCE_LOCATION.'/apps/davvag-notifcation/lib/bootstrap.php';require_once PLUGIN_PATH.'/sossdata/SOSSData.php';return \davvag_notification\Legacy::protectResetProducer($email);}catch(\Throwable $e){return false;}
      }
    
      private static function getValue($prop,$text){
        $i =strpos($text,"#".$prop."{")+strlen("#".$prop."{");
        $x=strpos($text,"}#".$prop.";");
        if($i>0){
          return substr($text,$i,$x-$i);
        }else{
          return null;
        }
      }
    }
?>
