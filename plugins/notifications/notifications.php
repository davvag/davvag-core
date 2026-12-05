<?php
/** Server-side email queue facade; SMTP remains owned by the selected tenant's notification worker. */
interface SOSSNotificationProducer {
    /** Resolve authorized source records and consent on the server. Never return an HTTP body as context. */
    public function notificationContext(array $reference): array;
}

final class SOSSNotificationException extends RuntimeException {
    public function __construct(public readonly string $reason, public readonly int $status=503, ?string $message=null) {
        parent::__construct($message??str_replace('_',' ',$reason));
    }
}

final class SOSSNotifications {
    /** Loads only the current tenant's installed backend; no keys or provider connections are created. */
    public static function Bootstrap(): void {
        if(!defined('TENANT_RESOURCE_LOCATION')||!defined('PLUGIN_PATH'))throw new SOSSNotificationException('notification_tenant_not_loaded');
        $file=TENANT_RESOURCE_LOCATION.'/apps/davvag-notifcation/lib/bootstrap.php';
        if(!is_file($file))throw new SOSSNotificationException('notification_app_not_installed',503,'Install DAVVAG Notifications for this tenant.');
        require_once PLUGIN_PATH.'/sossdata/SOSSData.php';require_once $file;
    }
    private static function call(callable $callback) {
        self::Bootstrap();
        try{return $callback();}
        catch(\davvag_notification\Fault $e){
            if(in_array($e->reason,['key_not_configured','key_file_not_readable','invalid_key','invalid_private_key_configuration','trusted_public_url_required'],true))
                throw new SOSSNotificationException('notification_setup_required',503,'Open DAVVAG Notifications > Setup to configure the shared private keys and public HTTPS address.');
            throw new SOSSNotificationException($e->reason,$e->status);
        }
    }
    /** Returns ['id'=>durable ID,'status'=>queue state]. Acceptance is not delivery. */
    public static function QueueEmail(SOSSNotificationProducer $producer,array $reference=[],array $options=[]): array {
        if(array_diff(array_keys($options),['scheduledAt']))throw new SOSSNotificationException('unsupported_email_option',422);
        return self::call(function()use($producer,$reference,$options){
            $adapter=new class($producer) implements \davvag_notification\TrustedProducer {
                public function __construct(private SOSSNotificationProducer $producer){}
                public function notificationContext(array $reference): array {return $this->producer->notificationContext($reference);}
            };
            return \davvag_notification\NotificationQueue::enqueue(array_merge($options,['channel'=>'email']),\davvag_notification\Context::fromProducer($adapter,$reference));
        });
    }
    /** Commit source changes and QueueEmail together; namespaces must be fixed by server code. */
    public static function Transaction(array $sourceNamespaces,callable $callback) {
        return self::call(fn()=>\davvag_notification\Store::transactionWithSources($sourceNamespaces,$callback));
    }
    /** Encrypt an app outbox snapshot using shared, retained keys without exposing key bytes. */
    public static function Seal(array $payload,string $purpose): string {
        return self::call(function()use($payload,$purpose){\davvag_notification\Support::code($purpose);return 'sossn1:'.\davvag_notification\Support::encrypt(['purpose'=>$purpose,'payload'=>$payload]);});
    }
    public static function Open(string $envelope,string $purpose): array {
        return self::call(function()use($envelope,$purpose){
            if(!str_starts_with($envelope,'sossn1:'))throw new SOSSNotificationException('invalid_outbox_envelope',422);
            $data=\davvag_notification\Support::decrypt(substr($envelope,7));
            if(!is_string($data['purpose']??null)||!hash_equals($purpose,$data['purpose'])||!is_array($data['payload']??null))throw new SOSSNotificationException('outbox_purpose_mismatch',409);
            return $data['payload'];
        });
    }
}
