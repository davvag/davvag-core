# DAVVAG CRM, Invoicing and Online Commerce

Feature analysis, AI integration roadmap and marketing campaign plan  
Reviewed: 17 December 2026

## 1. Business opportunity

DAVVAG has the foundations for a connected business platform: customer profiles, invoicing, payment collection, product management, inventory, online shops, delivery operations, messaging, reporting and AI tools. The strongest product direction is to connect these around one customer journey:

**Attract a visitor → capture an enquiry → follow up → sell online or invoice → collect payment → fulfil → encourage the next purchase.**

The immediate opportunity is to package the existing capabilities into clear offers, verify one complete sales journey, and add the missing CRM and campaign connections. More traffic will help only when enquiries are followed up and purchases can be completed reliably.

Suggested positioning:

> **DAVVAG: connect your customers, invoices and online shop, with AI assistance for sales, service and content.**

Use this as the intended product positioning. Demonstrate each connected workflow before advertising it as available.

## 2. Scope and evidence

All **99 top-level app folders** in `davvag-core/localhost/apps` were screened through their descriptors. Relevant service methods, selected implementations, components and app documentation were inspected for CRM, finance, commerce, marketing and AI capabilities. This includes newer apps absent from the June 2026 feature summaries.

This is a source review, not a live deployment, security, accounting or performance certification. A feature in the code does not establish that its schemas, permissions, credentials, providers or workers are configured in a deployed tenant. No campaigns were sent, ads purchased or production settings changed.

Status labels used throughout:

| Status | Meaning |
| --- | --- |
| **Present** | Supporting implementation or UI exists in the reviewed source; deployment still needs verification. |
| **Foundation** | Building blocks exist, but the complete proposed business workflow needs integration or validation. |
| **Proposed** | A recommended addition; the reviewed source did not establish a complete implementation. |

### Related app inventory

App names below are exact folder names, including existing spellings.

| Business area | Apps reviewed | What they contribute |
| --- | --- | --- |
| Customer records and billing | `profileapp.v1`, `profileapp`, `profileapp-admin`, `profile-catogory-creator` | Profiles, categories, status changes, invoices, receipts, deposits, transactions, purchasing and reversal/admin tools. |
| Accounts and access | `userapp`, `userapp_social`, `davvag-useradmin` | Registration/login, profile editing, social account flows and user/group administration. |
| Service business operations | `task-tracker`, `task-billing-estimates`, `davvag-task`, `davvag-scheduler` | Projects, tasks, assigned work, time logs, billing settings, estimates, invoice handoff and schedules. |
| Products and stock | `productapp-v2`, `productapp`, `product_marketplace`, `productcategories`, `inventory`, `stores`, `grn`, `uom` | Catalogue administration, categories, units, inventory, purchase orders, goods receipts and stock movements. |
| Storefronts and marketplaces | `davvag-shop-v2`, `davvag-shop`, `stelup_shop`, `raha`, `romashop`, `com_qti_students` | Product browsing, carts, checkout and order flows; variants include bidding, seller proposals and donations. |
| Orders and delivery | `order`, `pending-orders`, `davvag-orders`, `rider-orders`, `rider-pending`, `riders` | Pending orders/bids, approval/rejection, order status, rider operations and delivery administration. |
| Payments | `davvag-ipg`, `davvag-banking`, `davvag-banking-settings`, `davvag-directpay-lk`, `davvag-directpay-lk-settings`, `davvag-stripe`, `davvag-stripe-1`, `davvag-paypal`, `davvag-paypal-settings` | Gateway selection, bank deposits and gateway-specific checkout/collection services. These are separate implementations, not proof that every checkout supports every provider. |
| Finance configuration and reports | `currency-configuration`, `tax-master`, `davvag-reporting`, `lbc-dashborad-report` | Currency/tax setup, report designer, exports, outstanding balances, received payments and billing/collections reconciliation. |
| Conversations and notifications | `chat-agent`, `davvag-notifcation`, `davvag-email-settings`, `facebook-messanger`, `facebook-messanger-v1` | AI/human chat, profile resolution, delivery queue, provider setup, templates, Messenger webhooks, keywords and legacy broadcast tools. |
| AI and workflow tools | `ai-agent-creator`, `ai-chatgpt-agent`, `davvag-agent-flow`, `davvag-flow-designer`, `ai-dashboard` | Saved agents, provider/model configuration, conversations, connector flows, workflow design and usage/error reporting. |
| Marketing content and creative | `davvag-viral-content-manager`, `youtube-growth-agent`, `image-editor`, `image-editor-settings`, `asset-library`, `davvag-album`, `davvag-artical-app` | Content generation/analysis, video growth advice, graphics, SVG generation/editing, reusable assets, articles and albums. |
| Website and landing pages | `davvag-cms-v7`, `davvag-cms-v7-setting`, `davvag-cms`, `davvag-cms-davvag`, `davvag-cms-generalapps`, `davvag-cms-generalapps-v2`, `dock`, `dock-settings`, `i18n` | Site shells, content, navigation, themes, settings and localization building blocks. |
| Credits, events and digital products | `davvag-credit-points`, `davvag-events`, `lesson-market-place`, `lesson-manager`, `course-manager`, `learners-circle` | Credit wallets/rewards/coupons, ticketing, invitations, enrolment and course delivery as specialist commercial extensions. |
| Supporting platform tools | `davvag-app-manager`, `davvag-attributes`, `davvag-tools`, `davvag-hosting-console`, `davvag-developer` | App/schema setup, configurable forms, uploads, deployment and hosting administration. |

Specialist education/reference, travel, AR, mesh/device, sample and other unrelated apps are outside the core CRM offer. `davvag-etl-system` is labelled a sample app and is not counted as a proven migration pipeline. Specialist reporting and commerce apps should be adapted deliberately before reuse in a general business product.

## 3. CRM feature list

### Customer relationships and sales

| Feature | Status | Existing basis and business value |
| --- | --- | --- |
| Customer/company/contact records | Present | Profile forms, search and lookup in the profile apps; retain customer contact and address information. |
| Customer and supplier categories | Present | `profile-catogory-creator` and profile category handling; organize records by business relationship. |
| Profile status management | Present | Profile status forms/services support operational account status changes. |
| Registration and customer accounts | Present | User apps and storefront-specific login flows support account access. |
| AI enquiry capture linked to profiles | Present | `chat-agent` resolves profiles and stores visitor details and conversations; `davvag-agent-flow` has connector-based profile creation and conversation events. |
| Human support handoff | Present | `chat-agent` supports waiting/human-replied/closed states, assignment and staff replies. |
| Customer-related work and follow-up tasks | Foundation | Task/project assignment exists; a consistent CRM activity feed and sales follow-up workflow need connection. |
| Complete customer timeline | Foundation | Profile, transaction, task and chat records exist separately; unify them with clear permissions and identity matching. |
| Lead capture from campaign forms | Proposed | Connect website form submissions to profiles, source tracking, ownership and follow-up. |
| Sales opportunity pipeline | Proposed | Add stages, opportunity value, next action, expected close date and lost reason. Profile status is not an opportunity pipeline. |
| Sales scoring and prioritization | Proposed | Start with transparent rules from real interactions, then evaluate AI recommendations. |
| Purchase-based customer segments | Foundation | Transaction data and categories exist; recency/frequency/value segments need saved definitions and refresh jobs. |

### Invoicing, collections and service billing

| Feature | Status | Existing basis and business value |
| --- | --- | --- |
| Itemized invoices and due dates | Present | `profileapp.v1` invoice form/service supports customer details, lines, dates and balances. |
| Invoice discounts and configured taxes | Present | Invoice UI includes percentage/amount discounts and tax selection using configured tax data. Validate calculations for the intended business. |
| Invoice currency selection | Present | Currency configuration and invoice currency handling exist. Foreign-currency ledger entries are retained; the legacy profile summary only aggregates its base currency. Do not advertise automatic FX conversion or consolidated multicurrency accounting. |
| Printable invoices and receipts | Present | Dedicated invoice, receipt and deposit view/print components exist. Browser printing is separate from server-generated PDF documents. |
| Receipts, deposits and payment allocation | Present | Profile services support receipts/payments, deposits and transaction balances. |
| Transaction lists and search | Present | `profileapp.v1` has invoice, receipt, deposit and collection lists with filtering. |
| Invoice/receipt/deposit cancellation | Present | Dedicated cancellation methods exist; verify permissions and resulting ledger/balance behavior before rollout. |
| Customer ledger and outstanding balance | Present | Profile services maintain ledger entries and profile status totals, subject to the currency limitation above. |
| Billable work logs | Present | `task-tracker` stores project/task work logs and billing settings, including customer and task-type rate mappings. |
| Estimates from recorded work | Present | `task-billing-estimates` calculates amounts from logged minutes and configured hourly/minute rates, saves snapshots and prepares invoice drafts. |
| Estimate-to-invoice link | Present | Billing estimates integrate with `profileapp.v1` invoice creation and contain claim/freeze/recovery logic for billed scopes. Validate the whole workflow in the chosen tenant. |
| Supporting work-report PDF | Present | Billing estimates include a work-report PDF endpoint and renderer. |
| Automatic invoice delivery and reminders | Foundation | Invoice records and the shared notification queue exist; build trusted invoice producers, templates, schedules and stop rules. |
| General quotations and customer acceptance | Proposed | Work-log billing estimates are not proof of a complete quotation/approval/signature workflow. |
| Recurring invoices and subscriptions | Proposed | Scheduling exists, but a complete recurring billing lifecycle was not established. |
| General returns, credit notes and refund reconciliation | Proposed | Some specialized refund/reversal operations exist; a unified retail returns and credit-note workflow needs design. |

### Online shop, products and fulfilment

| Feature | Status | Existing basis and business value |
| --- | --- | --- |
| Product catalogue, categories and units | Present | Product apps, categories and UOM support organized product/service records. |
| Product publication to a store | Present | Product services include store publication/cross-domain operations; verify the target store and synchronization rules. |
| Storefront browsing, cart and checkout | Present | Shop variants expose product, cart, checkout and completion components/services. |
| Bidding and order requests | Present | `davvag-shop-v2` and `davvag-orders` include bid submission/confirmation and pending bid/order handling. |
| Seller messaging and proposals | Present | `stelup_shop` includes seller profiles, inbox/messages, follows, product comments and proposal accept/reject operations. |
| Seller payment onboarding | Present | `stelup_shop` contains Stripe Connect settings, seller onboarding, quotes, payment status and webhook handling; provider setup is required. |
| Bank and online payment options | Present | Banking, DirectPay, Stripe and PayPal apps contain collection flows. Validate each required storefront/provider combination and verified settlement path. |
| Inventory dashboard and low-stock view | Present | `productapp-v2` exposes stock totals, low-stock items, open purchase orders and recent movements. |
| Purchase orders and goods receipt | Present | `productapp-v2` supports purchasing, receiving goods, document views/printing and supplier payments. |
| Goods issues and stock adjustments | Present | Product services include goods issue and adjustment operations. |
| Pending, dispatched and closed order views | Present | Inventory/order handlers expose operational order statuses. |
| Rider and delivery administration | Present | Rider apps and storefront variants support rider/order workflows. Live GPS tracking and route optimization are not established. |
| Recover abandoned carts | Proposed | Add persisted cart identity, contact permission, checkout events, expiry and purchase-based suppression. |
| Store-wide promotions and referral codes | Proposed | Invoice discounts and credit coupons exist in specific contexts; general storefront promotions/referral attribution need integration. |
| Product recommendations and replenishment prompts | Proposed | Connect purchase/stock information to suggestions and a permission-aware notification flow. |
| Digital products and paid access | Present | Lesson Marketplace sells free/credit packages with enrolment controls; Asset Library supports free/credit asset acquisition. These are specialist flows. |

### Marketing, loyalty and business visibility

| Feature | Status | Existing basis and business value |
| --- | --- | --- |
| Landing pages, articles and visual content | Present | CMS/content apps, Image Editor and Asset Library support owned marketing content. |
| AI social post and SEO suggestions | Present | Viral Content Manager has analysis, generation, agent mappings and response/history records. |
| Social publishing queue | Foundation | Viral Content Manager saves publishing requests, with a `Manual Copy` default. This does not establish automatic cross-platform publishing or successful delivery. |
| YouTube growth planning | Present | YouTube Growth Agent provides authorized analytics, transcripts, content/metadata suggestions and experiments. It is a read-only advisor; users apply changes on YouTube manually. |
| Templated notification infrastructure | Present | `davvag-notifcation` has queue/history, templates, preferences/suppression, retries, provider adapters and worker/cron support. Providers and dispatch require setup. |
| Email, SMS, WhatsApp and Messenger channels | Foundation | Notification adapters and legacy Messenger tools exist. Each campaign needs a trusted producer, configured provider and applicable channel permission/template checks. |
| Email open/click analytics | Proposed | Notifications explicitly does not implement opens/clicks. Delivery acceptance is also distinct from inbox placement or reading. |
| Loyalty wallet, rewards and credit coupons | Present | `davvag-credit-points` provides balances, transaction history, reward claims, coupon redemption and administration. Connect retail earn/redeem rules before promising shop-wide loyalty. |
| Custom business reports and exports | Present | `davvag-reporting` supports report design/run/export/email. PDF/XLSX require their libraries; code falls back to HTML/CSV if unavailable. |
| Collections and reconciliation reporting | Present | `lbc-dashborad-report` has outstanding, received-payment and billing/collection reconciliation services; adapt education-specific assumptions. |
| Campaign-to-paid-sale attribution | Proposed | Add campaign/source tracking and event joins from lead through paid order/invoice. |
| AI usage and error visibility | Present | `ai-dashboard` exposes usage/error reporting; use it to manage AI operating costs. |

## 4. AI integration feature list

Reuse saved agents and provider configuration from **AI Agent Creator** and the shared AIAgent runtime. Use the existing chat, content and workflow apps where appropriate. CRM-specific actions below are proposed unless identified as already present.

| AI feature | Existing foundation | Integration to add | Measure of value |
| --- | --- | --- | --- |
| Sales enquiry assistant | `chat-agent`, `ai-agent-creator` | Answer from approved business/product information, capture intent and offer a staff handoff; add verified product/stock lookups. | Qualified enquiries and median first response time. |
| Lead qualification | Chat/profile records | Extract requested product, location, budget range if voluntarily supplied, urgency and next action into a reviewable lead draft. | Enquiry-to-qualified-lead rate. |
| Customer conversation summary | Stored chat sessions | Produce a short summary linked to the source conversation, unresolved questions and suggested task. | Staff handling time and summary corrections. |
| Next sales action | Tasks, profiles and invoices | Suggest whom to contact based on explicit enquiry/purchase signals and staff-defined rules. | Follow-up completion and qualified conversions. |
| Invoice drafting assistant | Product lookup and profile invoice form | Convert a staff request into a draft using stored products, approved prices and tax configuration. | Drafting time and correction rate. |
| Collection message assistant | Invoice balances and notification queue | Draft a polite reminder from the verified balance/due date; stop on payment, cancellation, dispute or opt-out where applicable. | Time to payment and reminder complaints. |
| Product content assistant | Viral Content Manager and saved agents | Draft titles, descriptions, FAQs and translations from verified specifications; staff approve publication. | Content completion and product-page conversion. |
| Campaign copy assistant | Existing post generation/history | Supply approved offer, audience, stock limits, CTA and brand rules; generate email, ad and social variants. | Qualified lead or paid-order results by variant. |
| Graphic and SVG assistant | Image Editor agent mapping and SVG generator | Create approved campaign graphics/templates; check product likeness, brand and licensing. | Asset production time and creative test results. |
| Video growth assistant | YouTube Growth Agent | Prepare video briefs, metadata and Shorts candidates; add campaign links manually and track resulting enquiries. | Qualified visits/leads from tagged links. |
| Inventory planning assistant | Stock/movement/purchasing data | Start with deterministic low-stock rules; later test demand/reorder suggestions against historical sales and supplier lead times. | Stockouts and excess-stock cost. |
| Management briefing | Reporting and AI usage data | Summarize source-linked sales, collections, stock and campaign figures; show missing data explicitly. | Decisions completed and report reconciliation accuracy. |

### Recommended integration flow

1. A website enquiry or authorized channel event resolves to a tenant-scoped profile. Handle uncertain matches through staff review rather than merging customers automatically.
2. Store the lead source, campaign, channel permission and staff owner. Retain the original enquiry as evidence.
3. Retrieve only the authorized customer/product/order information needed for the request and pass it to the mapped saved agent.
4. Validate the AI response into a draft: summary, suggested task, proposed invoice lines or campaign copy. Keep prices, tax, totals, stock and payment status under deterministic server logic.
5. Staff review commercial changes. Approved application actions call existing services; outbound messages use a trusted producer and the Notifications queue.
6. Record the result against the customer and campaign. Track model cost, errors, outcomes and staff corrections.

AI must not independently change prices, issue refunds, mark invoices paid, merge customer identities or invent stock/delivery commitments. Start with drafting and retrieval, then expand narrowly after measuring accuracy. These are implementation boundaries for the proposed system, not claims that all existing apps already enforce them.

## 5. Connections needed to make this one CRM

Prioritize a small shared data contract rather than another disconnected dashboard. The following records/events are **proposed**, not existing schema names or established event APIs.

| Connection | Minimum information | Why it matters |
| --- | --- | --- |
| Customer identity | Tenant ID, profile ID, linked account/channel IDs, verified contact data and reviewed duplicate matches. | Recognize the same customer across enquiries, orders and invoices. |
| Lead/opportunity | Profile, stage, owner, amount/currency, source, next action, lost reason and timestamps. | Make every enquiry accountable. |
| Campaign | ID, audience definition, objective, channel, offer, creative version, budget and active dates. | Compare campaigns consistently. |
| Marketing permission | Profile/contact, channel, purpose, permission source/time, withdrawal and suppression status. | Prevent sales-contact permission from being treated as permission for every promotion. |
| Commerce events | Viewed product, saved cart, started checkout, verified payment, fulfilment, cancellation and refund; include stable event IDs. | Recover carts and measure sales without counting retries twice. |
| Financial link | Store order reference, invoice reference, receipt/payment reference, amount, currency and verified status. | Reconcile revenue and collection; preserve distinct references across legacy variants. |
| Attribution | UTM parameters, landing page, campaign and lead/order/invoice references. | Identify which channels bring paying customers. |
| Action history | Source record, actor/agent, draft, approval, operation ID and outcome. | Explain automated actions and recover failed work. |

Choose one primary storefront and billing path for the pilot. `davvag-shop`/`davvag-shop-v2`, `profileapp`/`profileapp.v1`, and `raha`/`romashop` are variants; do not assume they are interchangeable or synchronized. Evaluate `profileapp.v1` and `productapp-v2` first because the reviewed source exposes the richer transaction/billing and inventory functions there.

For new email integrations, follow [Queue email from DAVVAG services](16-service-email-queue.md): use `SOSSNotifications::QueueEmail` with a trusted producer. Reuse stable operation identities on retries, and distinguish queued, provider-accepted and independently confirmed delivery states. Do not build a separate bulk sender around legacy broadcast endpoints.

## 6. Marketing campaigns to attract customers for DAVVAG

These campaigns sell the DAVVAG platform to businesses. Offers below are proposed pilot offers, not existing prices or contractual commitments. Launch only after the advertised workflow is demonstrated.

### Campaign A — Turn enquiries into paid work

- **Audience:** Service businesses, consultants and small agencies already managing clients, time and invoices separately.
- **Offer:** A short workflow consultation and a live demonstration using a sample customer, project, work log and invoice.
- **Channels:** Targeted educational posts, search-intent landing pages, partner referrals and permitted follow-up email.
- **Landing-page headline:** “From customer enquiry to invoice, with your work in one place.”
- **Sample copy:** “Track the customer, record the work and prepare the invoice with DAVVAG. See a practical service-business workflow and find where your team can save time.”
- **CTA:** **Book a workflow demo.**
- **Sequence:** Day 0 publish a workflow video; day 2 share the billing walkthrough; day 5 answer common setup questions; after an enquiry, assign an owner and agree the next contact.
- **Apps:** `profileapp.v1`, `task-tracker`, `task-billing-estimates`, CMS and `chat-agent`.
- **Success measure:** Qualified demos, attended demos, pilot activation and demo-to-paying-customer conversion. Track CRM lead stages manually until implemented.

### Campaign B — Bring your shop online

- **Audience:** Retailers, local product businesses and sellers taking orders through messages.
- **Offer:** A scoped pilot storefront featuring an agreed starter catalogue and one tested payment/fulfilment path.
- **Channels:** Product demonstrations, local business communities, retailer partnerships and a dedicated shop landing page.
- **Headline:** “Give customers a place to browse, order and buy.”
- **Sample copy:** “Show your products online and manage the orders behind them. Explore DAVVAG's shop, product and stock tools in a guided pilot built around your business.”
- **CTA:** **Plan my online shop.**
- **Sequence:** Show a mobile shopping demo, a stock/order walkthrough, then a business-specific pilot proposal. Explain setup scope and ongoing service clearly.
- **Apps:** Selected shop variant, `productapp-v2`, order apps, a verified gateway and CMS.
- **Success measure:** Qualified shop enquiries, pilot stores launched and first verified paid order per store.

### Campaign C — AI assistance your team can review

- **Audience:** Small teams spending substantial time replying to enquiries and producing product/social content.
- **Offer:** A demonstration of AI enquiry assistance, staff handoff and approved content drafting.
- **Channels:** Before/after workflow videos, webinars and useful articles linked to the demo page.
- **Headline:** “Give your team a head start on replies and content.”
- **Sample copy:** “Draft product copy, organize enquiries and hand conversations to a person when needed. See how DAVVAG's AI tools can assist your team with work you can review.”
- **CTA:** **See the AI workflow.**
- **Apps:** `chat-agent`, `ai-agent-creator`, Viral Content Manager, Image Editor and AI Dashboard.
- **Success measure:** Qualified demos, pilot usage, response quality and measured time saved. Avoid untested savings or sales guarantees.

### Campaign D — Partner-led business growth

- **Audience:** Web designers, business consultants, accountants/bookkeepers and marketing service providers.
- **Offer:** A partner introduction session and a jointly scoped client pilot. Define support responsibilities and any referral terms before offering compensation.
- **Channels:** Existing professional relationships, partner workshops and demonstration content partners can share.
- **Sample copy:** “Help clients connect customer records, invoicing and online selling. Explore a DAVVAG pilot with a clear setup plan and support scope.”
- **CTA:** **Discuss a client pilot.**
- **Success measure:** Active partners, qualified introductions, activated clients and support cost per referred customer.

## 7. Marketing campaigns businesses can run with DAVVAG

These campaigns grow the shop or service business using DAVVAG. Campaigns requiring proposed features can begin as small staff-managed tests using existing records and approved messaging; automated enrollment requires the integrations described above.

| Campaign | Audience and offer | Sequence and example copy | Execution needs | Main KPI |
| --- | --- | --- | --- | --- |
| **Welcome and first purchase** | New subscribers/enquirers with relevant marketing permission; useful guide or selected starter product. | Immediately: deliver the requested information. Day 2: show a product/use case. Day 5: invite a question. “Welcome to [Business]. Explore [category] and ask us which option suits you.” CTA: **Explore the range.** | CMS/shop and Notifications; add subscription/source capture and suppression. Discount is optional and requires a working redemption flow. | First paid purchase within 14 days of joining. |
| **Recover an unfinished checkout** | Identified shoppers who started but did not complete checkout and may be contacted for this purpose. | Test one reminder after 2–4 hours, one help message the following day, then stop. “Still considering [item]? Return to your saved basket or ask us a question.” CTA: **Return to basket.** | Proposed persisted carts, secure cart links and purchase checks; configured notifications. Recheck stock and price; stop after purchase, expiry or opt-out. | Incremental recovered paid orders versus an eligible holdout. |
| **New collection or seasonal offer** | Interested customers in the relevant category and delivery area. | Publish a short demo, a detailed product page and one permitted follow-up. “[Collection] is now available. View current options, prices and delivery information.” CTA: **Shop the collection.** | Product app, CMS/shop, graphics/content tools and verified stock. Scheduling and automatic social posting need validation or manual operation. | Paid orders, contribution after discounts and fulfilment capacity. |
| **Second purchase and replenishment** | Buyers of repeat-use products, timed to a plausible replacement interval. | One reminder near the normal reorder point. “Running low on [product]? Check current availability and reorder when you need it.” CTA: **Check availability.** | Purchase segmentation and scheduled producer are proposed; shop/notification foundations exist. Exclude unsuitable/nonrepeat categories. | Repeat purchase rate and contribution per contacted customer. |
| **Reactivate past customers** | Customers inactive beyond a business-defined interval, with valid permission and no open dispute. | Send a useful update, then one optional follow-up after a week. “Here is what's new at [Business]. If [category] is still useful, take a look at the latest range.” CTA: **See what's new.** | Proposed last-purchase segment and suppression checks; existing products/content/notifications. | Reactivated paid customers versus holdout; opt-outs and complaints. |
| **Refer a friend** | Satisfied customers after a completed purchase. | Invite sharing once the experience is complete. “Know someone who needs [product/service]? Share [link].” CTA: **Share with a friend.** | A simple share link can be manual. Unique referral codes, reward conditions and fraud checks are proposed; credit rewards need a verified retail connection. | New referred paying customers and reward cost. |
| **Invoice follow-up** | Customers with an active unpaid invoice; this is a service/collections workflow. | Test a notice before due date and reminders after due date, within agreed terms. “Invoice [number] for [amount/currency] is due on [date]. View the invoice or contact us if you need help.” CTA: **View invoice.** | Invoice producer and scheduler are proposed; use current balances, authenticated/scoped links and verified payment paths. Stop on payment/cancellation/dispute. | Days to payment and overdue balance; separate from marketing conversion. |

### One reusable AI campaign brief

Provide this to the mapped content agent before generating any campaign variant:

```text
Business: [name and approved description]
Objective: [qualified enquiry / paid order / repeat purchase]
Audience: [specific need, geography, language and permitted channel]
Verified offer: [product/service, current price, stock and real end date]
Evidence: [approved product facts, genuine customer proof, source links]
Tone: clear, helpful and specific
CTA and landing URL: [one action and one verified destination]
Output: 3 headlines, 2 short posts, 1 email subject/body and 1 graphic brief
Rules: use only supplied facts; mark missing information; do not invent
reviews, discounts, scarcity, delivery guarantees or financial benefits.
```

Review generated copy, links and current product details before publication. Start with English and add Sinhala/Tamil or other languages according to the actual audience; use a fluent reviewer for commercial wording.

## 8. How to reach the online market

### Build a destination that converts

Give each campaign a focused public page with a clear offer, useful images, current prices or a clear quote request, delivery/service area, genuine proof, contact details and one main CTA. Keep shopping usable on a phone. Measure whether people can find a product and finish checkout before increasing traffic.

Some existing app routes are hash-based. Verify what a public crawler receives, then provide stable, crawlable product/category/landing URLs, page metadata, canonical URLs and sitemaps where needed. Do not assume an internal app route is ready for search acquisition.

For eligible product pages, add accurate `Product`/`Offer` structured data, validate it and inspect indexing. Google describes this as eligibility for richer merchant results, not a guarantee of display. [Google merchant listing guidance](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing).

Evaluate Google Merchant Center product feeds and free listings for the actual country, products and store. Eligible products may appear across Google surfaces; visibility is not guaranteed. This feed integration is proposed for DAVVAG. [Google free listings guidance](https://support.google.com/merchants/answer/13889434?hl=en).

### Create demand with useful content

Pick one business audience and a narrow product/service category first. Publish content that answers purchase questions: choosing the right product, use demonstrations, price/quality differences, ordering steps and delivery/service coverage.

Use Viral Content Manager for draft ideas/copy, Image Editor for graphics, Asset Library for approved reusable media and YouTube Growth Agent for authorized video analysis and briefs. Publish through verified platform tools or manually until a working publishing integration has been demonstrated. Connect every campaign asset to a relevant tagged landing page.

### Add paid acquisition only when outcomes are measurable

Test a small number of ads with one offer and a clear audience hypothesis. Measure qualified leads and paid orders, then inspect fulfilment cost and returns. Do not scale on clicks, views or AI-generated performance predictions alone.

Retargeting and customer-list audiences are optional future integrations. Use only permitted data and exclude sensitive customer, financial, education and support information from advertising payloads. Meta requires the necessary rights/permissions and applies specific terms to customer-list audiences. [Meta advertiser data guidance](https://business.facebook.com/business/data-privacy/compliance).

### Build retention and distribution

Ask existing customers which products/services they need next, request genuine reviews after fulfilment, and use relevant welcome/reorder campaigns. Develop partnerships with businesses that already serve the audience. Expand into another region or language once the current offer produces repeatable sales and support can keep up.

## 9. Rollout and scaling plan

### First 90 days

| Period | Product/operations work | Marketing work | Evidence required to move on |
| --- | --- | --- | --- |
| Days 1–14 | Select the customer niche, primary storefront and billing apps. Verify one customer → order/invoice → payment → fulfilment journey. Configure notifications and staff responsibilities. | Build one focused landing page and the Campaign A or B demonstration. Establish baseline enquiries, sales, margins and support time. | A successful end-to-end pilot, reconciled payment and a working staff follow-up process. |
| Days 15–30 | Capture campaign source, owner and next action. Use a simple staff-managed opportunity register while the CRM pipeline is built. | Run one acquisition campaign and publish useful content weekly. Interview pilot users and record objections. | Qualified enquiries can be traced to campaigns and every lead has an owner. |
| Days 31–60 | Build the shared timeline/pipeline and selected notification producer. Pilot AI summaries/drafts and measure corrections. | Test welcome plus either cart recovery or invoice follow-up, according to the business model. Use holdouts where practical. | Measurable improvement over baseline, correct stop rules and manageable delivery/support failures. |
| Days 61–90 | Add paid-sale attribution, stock/reconciliation alerts and a repeat-purchase segment. Review capacity. | Expand the winning offer/channel gradually. Launch a partner or retention campaign. | Profitable acquired customers, reliable fulfilment and acceptable service/AI costs. |

### Four-week content calendar

| Week | Main content | Supporting content | CTA |
| --- | --- | --- | --- |
| 1 | Customer-to-invoice demo or mobile shop walkthrough. | Two short clips, one useful checklist and an FAQ post. | Book a demo / explore the shop. |
| 2 | A practical customer problem and its workflow solution. | Product/service explainer, staff Q&A and setup guide. | Ask a question / request a pilot. |
| 3 | A genuine pilot story with permission and measured results. | Objection-handling post and behind-the-scenes operations clip. | See the workflow / view the product. |
| 4 | Comparison of the tested workflows or products. | Webinar/live demo, recap and next-month topic poll. | Book a consultation / place an order. |

### Budget and commercial controls

Start with a total test budget the business can afford to lose; no sales forecast or ad cost is assumed here. An illustrative allocation is **40% acquisition tests, 25% content, 20% landing-page/conversion work and 15% retention/measurement**. Adjust for the team's existing capabilities. Use retargeting only when the audience and permissions support it.

For a first-order shop campaign, define the maximum acquisition cost from actual contribution:

**Revenue excluding tax − product/service cost − payment fees − delivery subsidy − discounts − expected returns − other variable costs.**

For DAVVAG subscriptions or service contracts, calculate an acceptable acquisition cost from observed gross profit, onboarding/support cost and a chosen payback period. Do not justify spend using unmeasured lifetime value.

Increase spend in small steps only after the reporting window shows acceptable contribution, payment reconciliation and delivery/support capacity. Pause expansion if inventory, collections or service quality deteriorates.

### Scale the operation alongside demand

| Growth pressure | Practical response |
| --- | --- |
| More enquiries | Assign ownership, response targets, next-action queues and human handoff; sample AI replies for accuracy. |
| More online orders | Make stock authority and reservation rules explicit; test simultaneous checkout and cancellation before promising availability. |
| More payments | Verify provider callbacks/server-side status, deduplicate payment events and reconcile against orders/invoices daily. |
| More messages | Run monitored notification workers with bounded retries, provider limits and suppression; inspect actual provider evidence. |
| Larger catalogues/reports | Measure slow requests, add appropriate indexes/pagination and move long exports/content work into bounded background jobs where needed. |
| More AI usage | Apply per-feature cost limits, cache safe repeated outputs, track errors/corrections and keep a usable staff workflow during provider failure. |
| More clients/tenants | Verify tenant-scoped authorization, permissions, private storage, backups and restore procedures before onboarding at scale. |
| More regions | Validate payment eligibility, currencies, pricing, tax configuration, language, service coverage and support capacity for each market. |

These are recommended operational improvements. This review did not establish traffic capacity, concurrency guarantees or complete cross-app tenant isolation.

## 10. Dashboard and success measures

Build the dashboard from verified application events and reconciled financial records. The existing report designer is a useful foundation; the complete marketing dataset and attribution joins still need implementation.

| Metric | Definition | Decision it supports |
| --- | --- | --- |
| Qualified leads | Enquiries meeting a written business-fit definition. | Which channels create useful demand? |
| Lead conversion | New paying customers / qualified leads in a defined cohort. | Is follow-up and the offer working? |
| Store conversion | Paid orders / measured store sessions for the same period. | Are visitors completing purchases? |
| Acquisition cost | Defined acquisition costs / new paying customers. Report paid-media-only and fully loaded costs separately. | Can the business afford growth? |
| Return on ad spend | Attributed net sales / ad spend, using a declared window and consistent currency. | Which ads merit further testing? This is not profit. |
| Contribution after acquisition | Net sales less variable costs and acquisition spend. | Is growth financially useful? |
| Repeat purchase rate | Customers making a second purchase / eligible customer cohort within a stated window. | Is retention improving? |
| Overdue balance | Unpaid balance on active invoices past their due date, separated by currency. | Where should collections focus? |
| Time to first response | Median and upper-percentile time from enquiry to a meaningful reply. | Does staffing match demand? |
| Delivery/fulfilment quality | On-time fulfilled orders, cancellations and returns. | Can operations support more sales? |
| AI cost and quality | Cost per completed action, failures and staff correction rate. | Which AI features earn their operating cost? |

Keep gross bookings, paid sales, invoice totals and collected cash separate. Do not combine currencies without an explicit exchange-rate policy. Declare the attribution model and retain unmatched sales as unattributed. For recovery/retention tests, compare with a similar holdout when practical so ordinary repeat purchases are not all credited to the campaign.

## 11. Suggested product packages

These are proposed commercial bundles, not current entitlements or published pricing.

| Package | Intended customer | Bundle to validate | Useful first result |
| --- | --- | --- | --- |
| **Customer and Billing** | Consultants, agencies and service businesses. | Profiles, invoicing/receipts, tasks/time logs, billing estimates and basic reports. | First customer and accurately supported invoice. |
| **Online Shop** | Retailers and product sellers. | Catalogue, selected storefront, inventory, order handling and one configured payment route. | First verified paid order fulfilled. |
| **AI and Growth** | Businesses with a working sales process. | Chat handoff, saved agents, content/graphics tools, AI usage reporting and selected CRM/campaign integrations. | A measured reduction in handling/content time or an improved campaign outcome. |
| **Specialist extensions** | Training businesses, event operators and creators. | Lesson Marketplace, course delivery, ticketing or credit-based asset sales as appropriate. | First correctly granted enrolment, valid ticket or authorized asset acquisition. |

Sell a clear onboarding scope, ongoing support level and measurable first result for each package. Validate the core billing/shop journey before adding more acquisition channels or AI actions.

## 12. Source references

Representative implementation references supporting this analysis:

- [Profile V1 descriptor](../davvag-core/localhost/apps/profileapp.v1/app.json), [profile and transaction service](../davvag-core/localhost/apps/profileapp.v1/services/profile/service.php), [invoice UI](../davvag-core/localhost/apps/profileapp.v1/components/frmInvoice/script.js).
- [Product V2 descriptor](../davvag-core/localhost/apps/productapp-v2/app.json) and [inventory/purchasing service](../davvag-core/localhost/apps/productapp-v2/services/product/service.php).
- [Task billing estimates](../davvag-core/localhost/apps/task-billing-estimates/app.json), [estimate service](../davvag-core/localhost/apps/task-billing-estimates/services/estimateapi/service.php), [calculator](../davvag-core/localhost/apps/task-billing-estimates/services/estimateapi/calculator.php) and [work-report endpoint](../davvag-core/localhost/apps/task-billing-estimates/services/estimateapi/work-report.php).
- [Shop V2 descriptor](../davvag-core/localhost/apps/davvag-shop-v2/app.json), [shop service](../davvag-core/localhost/apps/davvag-shop-v2/services/productsvr/service.php), [Stelup descriptor](../davvag-core/localhost/apps/stelup_shop/app.json) and [Stripe Connect implementation](../davvag-core/localhost/apps/stelup_shop/lib/StripeConnect.php).
- [PayPal collection service](../davvag-core/localhost/apps/davvag-paypal/service/app-handler/service.php), [banking service](../davvag-core/localhost/apps/davvag-banking/service/app-handler/service.php) and [DirectPay service](../davvag-core/localhost/apps/davvag-directpay-lk/service/app-handler/service.php).
- [Chat service](../davvag-core/localhost/apps/chat-agent/services/api/service.php), [agent flow service](../davvag-core/localhost/apps/davvag-agent-flow/services/flow-api/service.php) and [AI Agent Creator guide](../davvag-core/localhost/apps/ai-agent-creator/README.md).
- [Notifications guide](../davvag-core/localhost/apps/davvag-notifcation/README.md) and [shared email integration contract](16-service-email-queue.md).
- [Viral Content Manager service](../davvag-core/localhost/apps/davvag-viral-content-manager/services/viral-api/service.php), [YouTube Growth Agent guide](../davvag-core/localhost/apps/youtube-growth-agent/README.md), [Image Editor guide](../davvag-core/localhost/apps/image-editor/README.md) and [Asset Library guide](../davvag-core/localhost/apps/asset-library/README.md).
- [Reporting service](../davvag-core/localhost/apps/davvag-reporting/services/report-api/service.php), [collections/reconciliation service](../davvag-core/localhost/apps/lbc-dashborad-report/services/rpt-handler/service.php) and [AI Dashboard descriptor](../davvag-core/localhost/apps/ai-dashboard/app.json).
- [Credits descriptor](../davvag-core/localhost/apps/davvag-credit-points/app.json), [Events guide](../davvag-core/localhost/apps/davvag-events/README.md) and [Lesson Marketplace guide](../davvag-core/localhost/apps/lesson-market-place/README.md).

External market-channel guidance was checked on 17 December 2026 and linked beside the relevant recommendations. Campaign sequences, packages, budgets and roadmap priorities are planning proposals, not measured results.
