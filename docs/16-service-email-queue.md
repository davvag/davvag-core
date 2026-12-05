# Queue email from DAVVAG services

Use the shared framework plugin for new email producers, in the same way services import `SOSSData`:

```php
require_once PLUGIN_PATH.'/notifications/notifications.php';
$result = SOSSNotifications::QueueEmail($producer, ['id' => $authorizedRecordId]);
// ['id' => 'durable notification ID', 'status' => 'queued' | 'pending_review' | ...]
```

The plugin selects the current tenant's **DAVVAG Notifications** backend. The installed app code is `davvag-notifcation` (retain this existing spelling in paths). It handles encrypted storage, templates, idempotency, quotas, suppression, moderation, and retries. The service queues work; the notification worker connects to the provider. A successful result means durable acceptance, not successful delivery.

## Configure once per tenant

Install the Notifications app, its schemas and Composer dependencies, then run its permissions installer. Sign in as sysadmin and open **Notifications → Setup** to generate/adopt private key files, save the public HTTPS deployment address, and approve SMTP hostnames. Configure the email provider, approved sender, published templates, and required review/consent evidence in Notifications. Private folder and tenant `global/config` write access are required. Web and CLI must select the same tenant and have access to the same private storage.

Apps using this plugin do not create their own email encryption keys or SMTP settings. Dispatch remains paused until the operator enables it. For email, use **Notifications → Setup → HTTP cron job for email**: generate a cron token and schedule a GET once a minute using the complete displayed **Service URL**. The URL contains `cronKey=YOUR_TOKEN&limit=20&maxSeconds=20`; no headers or body are required. Use HTTPS on hosted servers, a 90-second timeout, and keep this credential-bearing URL private. This endpoint relays Events email and processes the email queue together. Full setup examples are in the app's `docs/http-cron.md`.

For mail-server settings and a test option, open **Notifications > Email SMTP**. Save the SMTP server, TLS/port, credentials and approved sender, approve an inbox you control, and use **Queue test email**. The GET cron sends eligible queued tests; **Refresh test result** shows the worker's sanitized SMTP outcome. Passwords remain masked, and tests respect dispatch pause, quotas and cooldowns. See the app's `docs/providers.md` for the full setup flow.

The CLI worker remains an alternative, including for other notification channels:

```text
php TENANT/apps/davvag-notifcation/bin/worker.php --limit=50 --max-seconds=45
```

`QueueEmail` always uses the queue, independently of legacy `Notify::sendEmailMessage` rollout settings. There is no direct SMTP or PHP `mail()` fallback on failure. Importing the plugin does not send mail or change rollout/provider settings.

## Implement a trusted producer

Implement `SOSSNotificationProducer::notificationContext(array $reference): array` in server code. Resolve records using SOSSData, verify ownership and permission, and choose the recipient/template from those records. Authenticate and check CSRF in the service before calling the plugin. Do not use an HTTP request body as context or let a browser select an arbitrary recipient, source app, purpose, priority, or template.

Example for an application with a `my_app_greetings` schema (illustrative schema/field names):

```php
require_once PLUGIN_PATH.'/notifications/notifications.php';

final class GreetingEmailProducer implements SOSSNotificationProducer {
    public function __construct(private string $ownerProfile) {}

    public function notificationContext(array $reference): array {
        $reply = SOSSData::Query('my_app_greetings', [
            'conditions' => [
                ['column'=>'id', 'operator'=>'=', 'value'=>$reference['id']],
                ['column'=>'ownerProfile', 'operator'=>'=', 'value'=>$this->ownerProfile]
            ],
            'pageSize'=>1, 'pageFrom'=>0
        ]);
        if (!$reply || !$reply->success || empty($reply->result)) {
            throw new RuntimeException('Greeting unavailable.');
        }
        $g = $reply->result[0];
        if (!$g->emailConsent || !$g->published || !$g->email) {
            throw new RuntimeException('Published content and email permission required.');
        }
        return [
            'sourceApp'=>'my-app', 'owner'=>$this->ownerProfile,
            'sourceReference'=>(string)$g->id, 'recipientReference'=>(string)$g->recipientId,
            'recipient'=>$g->email, 'template'=>'my-app-greeting', 'purpose'=>'greeting',
            'operation'=>$g->emailOperation,
            'expiresAt'=>(int)$g->emailExpiresAt, 'priority'=>2,
            'variables'=>['name'=>$g->recipientName, 'message'=>$g->message],
            'consent'=>'recorded_recipient_permission', 'sourceGuard'=>[]
        ];
    }
}

// Inside an authenticated, CSRF-protected service with a resolved actor:
$result = SOSSNotifications::QueueEmail(
    new GreetingEmailProducer((string)$actor['id']),
    ['id'=>$authorizedGreetingId]
);
```

Publish a matching email template with purpose `greeting` and declared `name`/`message` text variables in Notifications first. Pass raw text values; the template engine escapes HTML. URLs must be complete, trusted HTTPS URLs approved by Notifications. Keep arbitrary HTML, credentials, contact lists, and browser-provided authority out of the producer contract.

Persist `emailOperation` and `emailExpiresAt` with the source action. Reuse the same operation, payload, expiry, and explicit schedule when retrying a failed HTTP response. A matching retry returns the original notification ID without creating another send; changing content under the same identity fails with `idempotency_payload_mismatch`. A deliberate resend requires a new source operation, permission/consent checks, and appropriate acknowledgement of prior submission. Quotas and cooldowns still apply. `expiresAt` must be a future Unix timestamp within 30 days; priority is 0–2 (use 2 for greetings). Security/auth producers belong to the existing trusted authentication integration.

The optional third argument is `['scheduledAt'=>UNIX_TIMESTAMP]`; it must precede expiry. Other options are rejected. The channel is always email.

## Commit application changes with the queue

When a source update and queue entry must commit together, use the common transaction wrapper:

```php
$result = SOSSNotifications::Transaction(['my_app_greetings'], function () use ($producer, $id) {
    // Perform checked SOSSData source writes here; verify affected rows/revisions.
    return SOSSNotifications::QueueEmail($producer, ['id'=>$id]);
});
```

Declare source namespaces in server code, never from request values. The wrapper adds Notifications namespaces to the SOSSData transaction/capability scope. Every participating table must support the adapter's transactions; failures roll back both source changes and queued work. Do not call an external provider inside this transaction.

An app can instead retain a transactional source outbox and relay later. `Seal($payload, 'my-app-email')` and `Open($envelope, 'my-app-email')` protect its immutable delivery snapshot with the shared keyring; a purpose mismatch is rejected. Keep the sealed snapshot in the source transaction. Retain old encryption keys until every source outbox, notification record, and live token using them has migrated or expired. The Notifications encryption-update button migrates its own tables, not arbitrary app outboxes. Never log sealed payloads, private links, or secrets.

## Events integration

Events greetings and invitations save a sealed source snapshot with shared keys and retain their token/contact/published-revision checks. Its source transaction reserves limits atomically. The HTTP email cron relays through `SOSSNotifications::QueueEmail` and runs the Notifications email worker in the same request, so no CLI email task is needed. Alternatively run both CLI workers. Drive, payment, and other non-email Events jobs still use the Events CLI worker. The source job records `notificationId` and `relayed`; queue/review state is not a claim that email was delivered.

New Events email does not require `DAVVAG_EVENTS_KEY_FILE`, legacy SMTP files, or legacy email templates. Existing source jobs encrypted before this integration still require their original Events key to read; retain it for those jobs and any older Google Drive credentials. This update does not replace existing encrypted credentials or automatically resend historical/uncertain work. Existing Events jobs already marked running without relay ownership remain uncertain after lease expiry. Jobs claimed for relay can retry safely with the same durable notification identity.

Events rechecks source revocation and ownership at dispatch. Generic producer snapshots are immutable; applications needing their own later revocation checks must implement a reviewed backend source guard or cancel eligible unsent notifications through the authorized Notifications controls. Do not assume arbitrary `sourceGuard` fields execute custom code.

## Handle results and failures

```php
try {
    $queued = SOSSNotifications::QueueEmail($producer, ['id'=>$id]);
    // Return only the durable ID and safe queue state to the authorized owner.
} catch (SOSSNotificationException $e) {
    // Map $e->status and $e->reason into the service's normal error envelope.
    // notification_setup_required: complete Notifications > Setup.
    // quota_exceeded / recipient_cooldown: respect the bounded policy.
    // idempotency_payload_mismatch: refresh/reconcile the stored source action.
    // Never fall back to SMTP or log recipient data to diagnose a failure.
}
```

Unexpected datastore/runtime exceptions can also propagate to the service's standard error handler. Diagnose server-side without returning credentials or database details. `pending_review`, `blocked`, and `suppressed` are durable states: review the evidence rather than blindly enqueueing again. Templates, sender approval, provider readiness, and actual delivery must be verified separately.
