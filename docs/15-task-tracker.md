# Task Manager Context

Use this context when changing the tenant app at `davvag-core/localhost/apps/task-tracker`. The app-local `AGENTS.md` remains the detailed implementation guide.

## Runtime Shape

The app is registered as `task-tracker` and displayed as Task Manager. The active screens are split into `projects`, `tasks`, `my-tasks`, `time-tracker`, `task-view`, `task-work-log-summery`, and `task-work-log-detailed`. The requested `summery` spelling is retained in the component and route identifier.

## Project Billing Settings

Open **Billing Settings** in the Task Manager menu or use **Billing** on a project row. The `/billing-settings?projectId=...` route selects that project; the route without a project opens the project selector.

Each project has one billing currency from Currency Configuration and one cycle: `daily`, `monthly`, `quarterly` (every three months), or `yearly`. New settings initially select the configured base currency and monthly cycle. Saved inactive currencies remain visible but must be replaced with an active currency before saving.

Each project also maps one required billing customer through `profileapp.v1 / frmprofile-list-popup` in **Billing Settings**. Settings persist `customerId` (references `profile.id`) and a server-resolved `customerName`. Existing settings without a customer remain readable; select and save a customer before generating or invoicing estimates. The customer selector belongs to Billing Settings, and the estimate app uses this mapping automatically.

Each task type can have one product mapping, chosen through `productapp-v2 / frmproduct-list-popup`, and a non-negative price per `hour` or `minute`. The equivalent rate is displayed for reference. Prices use the project's selected currency, accept up to six decimal places, and are entered explicitly; product prices are not copied or converted. An explicit zero rate is valid. Removing a row removes that task type's mapping on the next save. Unmapped types have no configured rate.

`taskapi` adds three POST endpoints:

- `BillingOptions`: active configured currencies, default currency, controlled task types and supported cycles.
- `ProjectBillingSettings`: loads one accessible project's billing document.
- `SaveProjectBillingSettings`: validates project access/existence, accessible customer profile, active currency, cycle, unique task types, accessible product IDs, prices, and units.

`services/taskapi/billing.php` supplies these handlers through `TaskManagerBilling`. `task_manager_billing_settings` is a service-only namespace keyed by `projectId`. Its `rates` object field stores entries with `taskType`, `productId` (references `products.itemid`), server-resolved `productName`, `price`, and `unit`. Currency, cycle, and rates save as one document. The client supplies the last read `revision`; conditional updates and the project primary key reject conflicting writes. Deleting a project also removes its billing document. Settings do not generate invoices, schedule billing jobs, or change work-log calculations.

Users need existing access to `productapp-v2` to load the product popup. The app declares both Product Manager and Currency Configuration as dependencies; no anonymous access is added.

The customer popup also requires existing access to `profileapp.v1`, which Task Manager declares as an app dependency.

Task Manager styles consume the CMS v7 theme variables through scoped `--tm-*` aliases, including the project/task forms, work-log reports, password vault and timer. Shared controls provide focus, disabled, feedback and responsive states across docks. Existing icon actions have accessible names and standalone form labels are associated with their controls.

Offline regression checks (no live records are changed):

```powershell
& C:\xampp\php\php.exe tests/task-tracker-billing.php
node --test tests/task-tracker-billing.test.cjs
```

These cover backend validation, read/write access, reloads, revision conflicts, product selection, duplicate-save locking, retained edits on errors, and unsaved-change handling. They do not replace a live browser review of themes, mobile layouts, and the source app's product popup.

Frontend components call the `taskapi` service. The PHP implementation is `services/taskapi/service.php`, class `TaskManagerService`, and all persistence uses `SOSSData` with `task_manager_` namespaces.

## Billing Estimate App

`task-billing-estimates` is a separate app displayed as **Task Billing Estimates**. Open it from the app menu or the **Billing estimate** shortcut on either work-log report. Shortcuts preserve period, project, dates, and task type; select a single project if the source report covered all projects.

The app supports weekly, monthly and inclusive specific-date ranges using `TaskManagerService::postWorkLogDetailed`, so work inclusion and profile access match the reports. Each draft covers one project/currency. It groups exact logged minutes by task type, applies the project's saved hour/minute rates, and rounds each line half-up at the configured currency precision using integer arithmetic. The requested date range controls included work; the configured billing cycle is retained as metadata and does not silently alter that range.

Invoice handoff preserves those task-type lines: Qty is decimal hours (`minutes / 60`) with UOM `Hourly`, or logged minutes with UOM `Minutes`. Price is the configured rate for that task type/unit. Total is Qty × Price rounded at currency precision. Reopening the invoice popup for an existing draft uses this layout without regenerating the estimate. Exact work lines persist in the invoice document and remain visible in the saved invoice popup and print view, including when multiple task types share a product. Legacy product summaries remain available separately for older consumers; see the reusable invoice contract for details.

Generation saves `task_billing_estimate_temp`, a service-only persistent staging namespace (not a connection-scoped SQL temporary table). Each row stores project/date/task-type scope, currency/cycle/config revision, customer, generation time, draft revision, invoice status/link, and an object snapshot of the work logs, task-type rates, rounded amounts, totals and warnings. Drafts survive reopening and do not change when the underlying logs or rates change. Regeneration recalculates the same saved scope using current logs/configuration and conditionally replaces that row. A failed or conflicting regeneration retains the old snapshot.

Unmapped positive work minutes produce an explicit partial estimate and block invoicing until the configuration is fixed and the draft regenerated. An explicitly configured zero price is valid free work. Empty estimates can be saved but cannot produce invoices. There is no silent truncation: ranges exceeding 50,000 logs must be reduced. Saved-list pages contain 25 estimates.

`estimateapi` exposes POST `Options`, `List`, `Details`, `Generate`, `InvoiceDraft`, `CompleteInvoice`, and `WorkReport`. All saved-draft operations recheck current project access; invoice customer and product mappings are validated server-side. The caller cannot replace authoritative amounts or override the project customer through request payloads. Generation and regeneration inherit the customer from Billing Settings. `InvoiceDraft` rechecks that mapping, refreshes the draft's customer, and returns the reusable `profileapp.v1/frmInvoice` input. If the mapping changes while that popup is open, the save is blocked until the invoice is reopened from the estimate. Invoiced estimates retain their historical customer. Users review tax and confirm in the popup. The saved completion event sends the invoice ID to `CompleteInvoice`, which verifies the persisted source/customer/currency/details and returns the linked estimate. Invoice save also records the link server-side. Interrupted invoice saves remain claimed; reopening reconciles persisted header/detail records. Incomplete financial writes require review rather than automatic reissue.

Each opened estimate provides **Download work report (PDF)**. `WorkReport` accepts the saved `estimateId` and `revision`, rechecks project access, and returns `{filename, mime, content}` with a base64 PDF. The report uses the saved period, work entries, exact minutes, task-type/product rates, and rounded subtotal. Linked invoices supply their persisted supplier/customer header, logo, date, discount, tax and total after the service verifies the estimate/customer/currency link. Drafts use the saved customer and the domain supplier used by the invoice app. The report clearly labels drafts, partial/unpriced work, in-progress invoices and cancelled invoices. Downloading does not regenerate the estimate or create an invoice.

New and regenerated estimates save detail version 2 snapshots with work notes, staff names and IDs, and start/end dates and times, plus the customer address/contact snapshot. Historical snapshots without these fields continue to export their saved task titles and minutes, with an explicit missing-detail notice. Regenerate a draft to capture full detail; invoiced history is preserved. The PDF uses the existing global `mpdf` plugin and PHP `gd`/`mbstring`, reads only local tenant profile logos, and streams long notes across numbered pages. Offline report checks: `php tests/task-billing-work-report.php`; add `--render` to generate pagination/logo fixtures for visual inspection.

Invoicing freezes the project's inclusive date range and task-type scope across all estimates, including other drafts opened earlier. An **All task types** invoice blocks every overlapping estimate for the project. A specific type blocks that type and overlapping All-type requests; other task types remain available. Partial overlaps and shared boundary dates are blocked, while adjacent dates and different projects are independent. Both `invoicing` and `invoiced` reserve the scope. Generation, regeneration, invoice handoff and claim recheck the reservation under a project mutex in one `SOSSData::Transaction`, preventing two distinct drafts from billing the same work concurrently. The service-only `task_billing_project_mutex` schema provides the per-project guard; both it and the estimate table require transactional InnoDB storage.

**Open invoice** uses the reusable invoice view/print popup with its existing cancellation action. Only persisted invoice cancellation releases the billing scope. The cancellation service calls the estimate hook after updating the invoice; subsequent estimate requests also reconcile cancelled headers if that hook was interrupted. Missing invoices do not unlock billing. The original estimate becomes `cancelled` and keeps its snapshot and invoice ID for reference. **Generate replacement estimate** creates a new estimate for that saved scope. Cancelling one type does not release another type's reservation. The existing invoice cancellation rules still apply, including rejecting paid invoices.

The app is registered in `tenant.json` and the existing Task Manager/Invoice administrator group. No public or additional user-group access is added. Its interface follows the CMS variable, scoped styling, labeled form, focus, feedback and responsive layout rules.

Offline checks:

```powershell
& C:\xampp\php\php.exe tests/task-billing-estimates.php
node --test tests/task-billing-estimates.test.cjs
```

See [Reusable Invoice Popup](12-reusable-app-patterns.md#reusable-invoice-popup) for the cross-app contract.

## Task Type Contract

Each task stores one `taskType` string in `task_manager_tasks`. The schema allows up to 50 UTF-8 characters, while the service restricts values to the controlled taxonomy returned by `POST ListTaskTypes`:

```text
Support
Development
Quality Assurance
Bug Fix
Meeting
Research
Design
Documentation
Deployment
Maintenance
Training
Administration
Other
Uncategorized
```

New tasks require a type in both the browser and `SaveTask`. The service canonicalizes case-insensitive matches to the declared spelling and rejects unknown values. Read paths normalize missing or blank legacy values to `Uncategorized`, so tasks created before the schema change remain visible and reportable. New tasks imported by `TaskEmailClient` are categorized as `Support`.

The task list, My Tasks, Task View, and Time Tracker identify the linked task type. The taxonomy is owned by the backend; browser components must load it through `ListTaskTypes` rather than duplicating it.

## Work Log Reporting

`WorkLogSummary` and `WorkLogDetailed` share `prepareWorkLogReport()` and `schemas/task_manager_work_log_report.json`. Their request filters are:

```text
period: weekly | monthly | specific
startDate: YYYY-MM-DD
endDate: YYYY-MM-DD
projectId: optional positive integer
taskType: optional value returned by ListTaskTypes
```

The raw query joins work logs to tasks and projects. It applies the inclusive work-date range, optional project filter, optional task-type filter, and project-access `EXISTS` condition before PHP aggregation. Missing task types are mapped to `Uncategorized` in SQL so that category can also be filtered.

Both report routes preserve `period`, `startDate`, `endDate`, `projectId`, and `taskType` when navigating between Summary and Detailed. The summary task nodes and detailed rows expose `taskType`; exact minute totals must remain identical between both endpoints for the same effective filters and profile permissions.

## Change Checklist

When changing task types, keep these locations aligned:

1. `TaskManagerService::taskTypes()` and `canonicalTaskType()`.
2. `schemas/task_manager_tasks.json` for persisted task fields.
3. `schemas/task_manager_work_log_report.json` for joined report fields and filters.
4. Task creation/edit UI and both report components.
5. `services/taskapi/component.json` when adding or renaming endpoints.

Validate PHP syntax, JavaScript syntax, every affected JSON schema/descriptor, and the raw-query placeholder contract before browser testing.
