ALL ADS MANAGER — COMPLETE NETLIFY PROJECT

Deploy the complete repository/project root, not only the public folder:
- public/ (customer website and public tracking/payment return pages)
- netlify/functions/ (server-side integrations)
- supabase/migrations/ (database migration history)
- package.json
- netlify.toml
- README.txt and this file

247BOOSTR ACCOUNT SUPPLIER 2
The customer app includes Supplier 2 catalogue/order integration for 247Boostr account listings, social growth services, one-time verification activations and longer rentals. Customer catalogue/order endpoints require a valid customer session; the separate admin catalogue/order viewer requires an administrator session. The 247Boostr API key is read only from the server-side Netlify variable BOOSTR247_API_KEY; never place it in browser code or commit it to the repository.

Confirmed retail additions: account markups are per account — Instagram +₦2,500; TikTok +₦3,800; YouTube +₦3,800; Facebook +₦4,500; Twitter/X +₦3,500; Gmail +₦1,000; Outlook +₦1,000; Telegram +₦1,000. Growth markups are fixed per order (added once to the supplier's rate × quantity) — Instagram +₦800; TikTok +₦1,000; YouTube +₦1,000; Facebook +₦2,000; Twitter/X +₦1,100; other platforms/services +₦500. Individual Number 1 is NexOTP; Individual Number 2 is DanSMS; Individual Number 3 is 247Boostr and adds +₦4,200 per activation or rental number. Unlisted marketplace account categories and Supplier 2 VPN listings remain unavailable until their retail markups are explicitly approved; no default markup is guessed.

247Boostr Supplier 2 is now available in the customer account catalogue, social-growth page and Individual Number 3 activation/rental page. Social-media account catalogues combine Rediprofiles and 247Boostr; DanSMS product listings are not included until its separate product API is verified. Customer purchases reserve the customer wallet atomically, call the supplier server-side, retain order status and delivery data, and refund definite supplier rejections. Uncertain network outcomes remain pending and must not be retried blindly. The supplier must have its own funded 247Boostr balance. Out-of-stock or unconfirmed-stock account items are not purchasable. Live provider purchases and wallet reconciliation still require production testing.

EXISTING CONFIGURATION — PRESERVE IT
Keep the existing Supabase project, customer/admin login model, Netlify site and working Gmail delivery settings. Do not replace working secrets or payment settings as part of this update.

The current integrations use the existing environment variables, including:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- PAYSTACK_SECRET_KEY (use the approved LIVE secret for real payments)
- NEXOTP_API_KEY
- REDIPROFILES_API_KEY (Social Media Account Supplier 1; server-side only)
- VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (Web Push; server-side keys)
- METERED_APP_NAME and METERED_TURN_API_KEY (use only a verified free/no-cost Metered TURN tier; do not enable paid overages; server-side only)
- BOOSTR247_API_KEY (247Boostr Supplier 2 API key; server-side only)
- DANSMS_API_KEY (DanSMS SMS 2 API key; server-side only)
- SHADOW_OTP_API_KEY
- SHADOW_OTP_PKR_NGN_RATE
Preserve any additional variables already configured for other services. Never put service-role keys, payment secrets, Gmail app passwords or supplier API keys in public browser code.

SUPABASE DATABASE MIGRATIONS
The complete SQL migration inventory is in SUPABASE_MIGRATIONS_ORDER.txt. The old consolidated supabase/ALL_ADS_MANAGER_PENDING_SUPABASE_UPDATES.sql, supabase/ALL_ADS_MANAGER_CALLS_SETUP.sql and supabase/ads-manager-public-profile-id.sql files are retired comment-only notices; do not execute them. It lists every migration file included in this project, including the older login, wallet, social, status, chat, WebRTC, ad-connection and messaging migrations, plus the newest corrections.

Before applying SQL, compare the list with the connected Supabase project's migration history. Apply only files that are not already applied, in dependency order. Do not reset the database or rerun historical migrations. The list includes a historical wallet-withdrawal migration marked DO NOT APPLY; later security migration disables wallet withdrawals.

The current correction-pass additions, if not already applied, are:
- 20261128120000_dansms_customer_wallet_orders.sql
- 20261128130000_social_signup_free_coins_ten.sql
- 20261128140000_paystack_fee_and_coin_minimum.sql
- 20261128150000_247boostr_customer_orders.sql
- 20261128160000_dansms_status_completion_retry.sql
- 20261128170000_shadowotp_fixed_customer_price_800.sql
- 20261128180000_247boostr_partial_order_refunds.sql
- 20261128190000_social_phone_style_profile_ids.sql
- 20261128200000_remove_platform_community_groups.sql
- 20261128210000_dansms_global_rate_limit_and_poll_cooldown.sql
- 20261128220000_external_video_interactions.sql

The WebAuthn migration 20261128195000_aam_tools_webauthn.sql remains pending only and is not included in the normal apply list until the user authorizes it.

PAYSTACK FEES AND SOCIAL COIN MINIMUM
The new Paystack fee migration adds a flat ₦50 transaction fee to customer wallet deposits, Money Coin purchases, direct customer service purchases, the 20-minute advertising-payment unlock, Admin Wallet deposits and the admin-only Apple purchase. The entered amount remains the amount credited or service value; the fee is added to the Paystack checkout total and is not credited to the wallet. Minimum Money Coin purchase is ₦100. New social signups receive 10 Free Coins; existing customers' balances are not reduced by this migration. Apply migrations 20261128130000 and 20261128140000 only after confirming earlier social and wallet migrations are present. Apply 20261128150000 after the customer wallet foundation and Rediprofiles order tables are available.

TEMPORARY EMAIL PRICE
Shadow OTP temporary email pricing is the live converted supplier cost plus ₦1,400. Supported domains remain visible; out-of-stock or unavailable options are shown as unavailable rather than hidden. Apply supabase/migrations/20261129110000_shadowotp_email_markup_1400.sql after checking migration history and the Shadow OTP wallet-order foundation.

AUDIO LIBRARY
The post/status sound picker searches Audius and Internet Archive in one search. Pixabay discovery-video likes and comments are stored in aam_social_external_video_likes and aam_social_external_video_comments; apply 20261128220000_external_video_interactions.sql and 20261204050000_pixabay_feed_source.sql if missing. Audius results are limited to CC0, CC BY and CC BY-SA tracks that are streamable/downloadable and not stream-gated; Internet Archive results are limited to public-domain/CC0 files. Attribution is stored with the selected sound. The picker caps downloads at 20 MB and 10 minutes. No Audius API key is required. Check each track's displayed licence before publishing.


VPN PRODUCTS AND CATEGORY SEPARATION
VPN products have their own customer-facing page and are not mixed into Social Media Accounts, SMS verification or Netflix. The current VPN page uses live Rediprofiles products and its +₦700 non-email markup. DanSMS VPN products are pending a verified product API. Netflix remains a separate service with the exact customer label “Netflix Phone/Laptop Login (1 Month)” and fixed ₦7,100 price. eSIM remains unavailable until a verified provider catalogue, order API and Naira price are confirmed.

MEDIA TOOLS
Customer labels do not use the word “AI”. Current order prices: Clothes Changer ₦800; Swap Face ₦3,950; Text to Image ₦300 per image; Image to Video ₦10,000; Kissing Image ₦500. These are order/queue workflows with manual administrator fulfilment; no paid image/video API is required. Swap Face and Kissing Image require consent confirmations. Clothes Changer is restricted to changing clothing while the person remains fully clothed. A Clothes Remover/undressing tool is not included. Admins upload finished image/video files directly to the customer History.

COMMUNITY GROUP CLEANUP
The latest migration removes only platform-managed community/manager groups and the automatic platform-group membership trigger. Customer-owned group conversations and group-member records are retained. The chat UI uses generic “Group” labels. No separate group-invitation table/flow was found in this source, so invitation behavior still requires confirmation.

DANSMS RATE LIMITING
All DanSMS API calls pass through a global 60-requests-per-minute Supabase rate guard. Customer OTP status checks are limited to one check per order every three seconds. Apply 20261128210000_dansms_global_rate_limit_and_poll_cooldown.sql after the DanSMS order-table migration. No live DanSMS calls were made during mock tests.

SMS PROVIDERS
SMS 1 remains NexOTP. SMS 2 is DanSMS and uses DANSMS_API_KEY. Retroster SMS is separately tracked from DanSMS; its API integration is not included until its own endpoint/authentication details are verified. Do not treat Shadow OTP as Retroster.

WEBRTC AUDIO AND VIDEO CALLING
The only active calling transport is native browser WebRTC (RTCPeerConnection), with Supabase-backed authenticated signalling and a Metered Open Relay TURN configuration only when a verified free/no-cost tier is available and configured. The old provider-specific call functions have been removed. A few already-versioned Supabase migration filenames retain their historical names; do not rename or delete those migration files because their version history may already exist in the connected database. They create the shared call records used by the current WebRTC implementation, not a third-party calling service.

Apply these migrations in order after the customer/account foundation, only if they have not already been applied:
1. supabase/migrations/20261119100000_livekit_call_tables.sql
2. supabase/migrations/20261119190000_admin_livekit_call_identity.sql
3. supabase/migrations/20261119200000_livekit_one_active_call_per_customer.sql
4. supabase/migrations/20261119210000_livekit_one_active_call_per_admin.sql
5. supabase/migrations/20261119220000_livekit_photo_avatar_coin_charge.sql
6. supabase/migrations/20261124150000_unified_webrtc_call_signals.sql

Set METERED_APP_NAME and METERED_TURN_API_KEY in Netlify only if the Metered account offers an approved free/no-cost tier. Check its current usage allowance; monitor usage and do not enable a paid tier or overage without approval. The existing Supabase call signalling and native RTCPeerConnection media path remain in place; no LiveKit or Turnix service is used. The current signalling event table is aam_call_signal_events; aam_call_signals is not the expected table name.

The WebRTC call flow, avatar and voice-effect modules have passed source-level syntax checks only. They still require real two-device testing for incoming calls, microphone/camera permissions, iPhone audio playback, TURN connectivity, network changes and reconnection.

CHAT AND PROFILE ADDITIONS
After the social foundation migrations above, apply these additive migrations in timestamp order, only if not already applied:
- supabase/migrations/20261121100000_social_status_stories.sql
- supabase/migrations/20261124_social_post_audio.sql
- supabase/migrations/20261124_social_public_profile_id.sql
- supabase/migrations/20261124100000_chat_typing_indicators.sql
- supabase/migrations/20261124120000_status_audio_chat_edit.sql
- supabase/migrations/20261125100000_chat_message_reactions.sql

These add Status stories, audio posts, public profile IDs for starting chats, typing indicators, voice-note/edit support and persistent message reactions. The message-reactions migration must be applied before reactions can be saved. Do not reset the database or rerun earlier migrations.

PASSWORD RECOVERY


WALLET
Customers can add funds and view payment history. There is no customer withdrawal feature. Existing balances and wallet transaction history are preserved.

PAYMENTS
Add Funds remains server-initialized through Paystack and supports NGN 100–3,000,000. Service-payment initialization now starts immediately; network requests have bounded timeouts. Do not claim real-money settlement is verified until the live Netlify deployment, Paystack webhook and actual live transaction have been checked.

DATABASE SETUP
- Apply supabase/migrations/20261122190000_nexotp_wallet_orders.sql before enabling NexOTP number purchases.
- If customer/Admin wallet migration status is uncertain, use supabase/ALL_ADS_MANAGER_WALLETS_SETUP.sql. It includes the existing customer wallet, administrator wallet and NexOTP order migration.
- Run the read-only API & Database Checks from Admin Wallet after deployment. It checks the current Supabase wallet tables/RPC and NexOTP API catalogue without creating a payment or number order.

ADMIN SUPPLIER PURCHASES
The administrator can use the separate Admin Wallet to purchase available NexOTP verification services at supplier cost, with no customer markup. Ready-made social-media accounts can be purchased from the Rediprofiles catalogue at supplier price, also without customer markup. These purchases use administrator funds, not customer wallet balances. Live supplier purchases still require valid API keys, live supplier stock and sufficient Admin Wallet balance.

NexOTP uses its documented NGN prices and live stock. Customer markups are USA +₦1,900, Canada +₦1,500, UK +₦1,950 and all other countries +₦1,950. The order endpoint rechecks price and stock before purchase. The available NexOTP number types are short-term US, 30-day US and other-country short-term services.

EMAIL

SECURITY AND CUSTOMER ACCOUNTS
Customer accounts remain username plus four-digit code. Registered email is used for customer-controlled password recovery by six-digit email code, as well as the existing administrator announcements and customer History notifications. Administrators cannot change customer passwords or four-digit codes. Never enable username-only password changes.

PUSH NOTIFICATIONS
The server-side push flow can notify the administrator about new customer support messages and newly confirmed service payments. Customers can receive notifications for administrator replies, published account notes, service-order status changes, confirmed service payments, successful wallet deposits, delivery status changes, completed editing orders, completed Consignment Box Videos, incoming NexOTP verification codes/status events, and incoming ShadowOTP email verification codes. The notification subscription is tied to the existing customer/admin login session. This is source-level functionality only until deployed and tested with real device subscriptions. For iPhone, install the website using Add to Home Screen on a supported iOS version and grant notification permission; ordinary Safari tabs do not provide the same installed-web-app push experience. System notification sound follows device notification settings.

APP INSTALLATION
The website is configured as an installable Progressive Web App (PWA) using display mode standalone. Customers can add it to their phone home screen on supported browsers. This hides the normal browser address bar when launched as an installed web app, but the phone operating system can still switch apps or minimize it. Google Play Store and Apple App Store distribution are not included in this Netlify website package; they require a separate native/TWA wrapper, store developer accounts, store assets, policy compliance and review.

SERVICE LABELS
Customer menu labels include TikTok Dollar Funding and NextPlace Login. The NextPlace customer email field is the address to receive the login after fulfilment. Facebook Phone requests collect business email, Facebook Page/Ad Account ID, whether 2FA is enabled, total amount and payment method. Never request or store Facebook passwords or 2FA codes.

BUILD AND VERIFICATION
The GitHub Actions workflow .github/workflows/package-all-ads-manager-source.yml checks JavaScript syntax and packages the complete project root as All-Ads-Manager-Final-Source.zip. A successful source build does not prove live Netlify, Supabase, Paystack, Gmail, push notifications, supplier APIs or two-device calls work; those require live environment and device checks. A successful source build does not prove the live Netlify, Supabase, Paystack, Gmail or supplier systems are working; those require deployment and real environment checks.

PIPEBOARD — MANAGER PROMOTION PROVIDER CONNECTION
The customer-facing Manager Promotion feature accepts advert pictures and descriptions and queues submissions for administrator review. It does not start campaigns or deduct Money Coins until the provider connection is genuinely ready.
Pipeboard documents two different credential paths:
- A standard Pipeboard API token can call the MCP tools for advertising accounts already connected to that Pipeboard account, subject to the token's write permissions and account scope.
- The Partner API key is specifically required to provision a separate Pipeboard user for each All Ads Manager customer and generate that customer's OAuth connection link. The partner flow uses POST /api/v1/partners/users and POST /api/v1/partners/oauth/start.
Do not treat a standard API token as a Partner API key. If All Ads Manager uses one shared advertiser account, the standard token may be sufficient after the account is connected and granted full write access. If each All Ads Manager customer must connect and own a separate advertiser account, Pipeboard Partner API approval/key is required. Until the intended account model and provider connection are verified, campaign pricing/payment remains disabled and promotions cannot go live.

SOCIAL STATUS FEATURE (added 2026-11-21)
- Apply the additive Supabase migration `supabase/migrations/20261121100000_social_status_stories.sql` before deploying the updated app. It creates the 24-hour Status and view-tracking tables and does not change existing customer/admin login or other service tables.
- Deploy the complete project root, including `netlify/functions/social-status.mjs`, `public/social.js`, and `public/social.css`.
- Status media uses the existing private `aam-social-media` bucket and existing server-side customer session model. No new secret is required.
- Status creation, listing, view markers, owner deletion and automatic expiry filtering are implemented. Expired records are excluded from reads; they are not physically purged by a scheduled job.
- Test with two customer accounts: publish text, image and video Status; view a followed customer's Status and confirm its viewed marker; delete an own Status; verify expiry behavior using a test record with an expired timestamp. Confirm that an unfollowed private profile is not exposed.

TOOLS DEVICE BIOMETRIC VERIFICATION
-----------------------------------
The TOOLS entry now uses server-verified WebAuthn/passkeys rather than a
browser-only credential ID stored in localStorage. Registration and later
authentication responses are verified by @simplewebauthn/server in
netlify/functions/tools-biometric.mjs. Challenges are single-use, expire
after five minutes, and are tied to the signed-in customer session. Only
credential public keys and counters are stored; fingerprint/face templates
remain inside the device authenticator.

The pending Supabase migration is:
  supabase/migrations/20261128195000_aam_tools_webauthn.sql

It creates private credential and challenge tables. The migration has NOT
been executed. Do not expect this gate to work against a database until the
user explicitly authorizes and applies the pending SQL updates. The function
uses the existing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment
variables. WebAuthn requires HTTPS (except localhost) and validates the
browser origin against the request host.

SOCIAL PROFILE ID FORMAT
The latest migration changes displayed profile IDs to 11-digit phone-shaped values beginning 0803. These are app profile identifiers, not customer telephone numbers. The previous numeric IDs are retained in legacy_public_profile_id and remain searchable so existing shared IDs continue to work.


GENFLO API KEY MANAGER (2026-11-29)
----------------------------------
The administrator dashboard now includes Admin Settings -> Genflo API Manager. Open the official Genflo site, create/sign in to the account, generate a key, paste it into the manager, and choose Save & Test New Key. The key is stored in the private Supabase aam_provider_api_keys table through the Netlify server function; it is not placed in browser storage or exposed to customers. A saved dashboard key takes precedence over the legacy GENFLO_API_KEY Netlify environment variable. Changing the key after this version is deployed does not require another Netlify deployment.

One-time setup: confirm that public.aam_provider_api_keys exists in Supabase. If it does not, run supabase/migrations/20261129130000_genflo_admin_api_key_settings.sql once. Do not rerun if the table already exists. The Netlify function requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, plus a valid administrator session. Key verification uses a GET for task_id=0 (not a generation POST), so the verification check does not create a billable generation task.

Scope note: this change installs secure key replacement and verification. It does not by itself wire the customer-facing image/video buttons to Genflo task creation; that is a separate generation-flow integration and must be completed before those tools can generate media.

ACCOUNT CATALOGUE PRESENTATION / SECURITY
- The customer account screen shows two generic, separate catalogue sections. Each section generates platform buttons from that supplier's current catalogue; the same platform can exist in both sections. Product stock, price, item IDs, order creation and order history stay separate. Supplier names are not shown to customers.
- The read-only account catalogue endpoint requires an active customer or administrator session. The app passes the matching session token; do not remove this check.
- The second catalogue needs its private BOOSTR247_API_KEY environment variable in Netlify. Keep all provider keys server-side.
- The Social Logs API document previously reviewed belongs to a separate DS SMS HUB domain; it is not the same integration as the current account providers or DanSMS SMS API. It has not been added to this ZIP.

NOVEMBER 29 ADDITIONS — SHADOW OTP SMS + VOICE CHANGER

Shadow OTP SMS verification numbers are a separate customer service from the existing Shadow OTP Temporary Email feature. Temporary Email was already present and was not replaced. SMS catalogue calls use the documented Shadow OTP SMS endpoint at /stubs/handler_api.php with getCountries, getServices, getNumber, getStatus and setStatus. The API key stays server-side in SHADOW_OTP_API_KEY. Set SHADOW_OTP_PKR_NGN_RATE to the current PKR→NGN conversion rate; SMS purchases remain disabled if this value is missing or invalid. Customer prices add the configured markup to the live supplier price. The new database migration is 20261129150000_shadowotp_sms_numbers.sql. The customer SMS page is separate from Temporary Email, and administrator order visibility is available in Customer Wallet Orders.

Voice Changer customer flow is separate from ordinary free voice notes. Customer Settings and the chat composer include Voice Changer; it retrieves provider voices server-side and only presents voices whose provider metadata explicitly identifies male/female. The UI requires seven verified voices of each gender; it does not invent gender labels. Converted audio is stored in the private aam-social-voice bucket. The customer billing rule is 800 purchased Money Coins, deducted only when the customer manually sends the converted voice note. Free signup/reward coins cannot be used. Conversion failures, cancellation, preview and unsent conversions do not debit the customer. The provider API key is stored privately in aam_provider_api_keys by the existing admin Voice Changer connection page and is never returned to customer clients. Admin-to-customer conversion has a separate free-send RPC and does not debit the customer wallet. Apply the ordered Voice Changer migrations listed in SUPABASE_MIGRATIONS_ORDER.txt.

Before enabling live purchases, apply all new migrations to the Supabase project, set SHADOW_OTP_PKR_NGN_RATE in Netlify, confirm SHADOW_OTP_API_KEY is valid, and connect a fresh VoiceChange API key from the admin Voice Changer settings. Do not reuse any API key that has previously been pasted into a chat. Provider, Supabase, Paystack and physical iOS/Android tests are not performed by static local checks; complete those checks before production launch.


2026-11-29 historical erroneous update: migration 20261129220000_voicechange_naira80_settings.sql briefly changed the billing model incorrectly. It is superseded by 20261129230000_voicechange_800_money_coins.sql, which restores the required 800 purchased Money Coins charge. Do not treat the historical Naira migration as the current rule. Customer voice selection is now surfaced in customer Settings and saved to the customer preference record, applying across chats and devices; turning the setting off keeps normal voice notes free. Admins also have a free convert-preview-send voice-note workflow in each private customer message screen, using the same verified 7 male / 7 female voice list. A converted recording is previewed before the second manual send tap. Do not treat this as live-provider/device verified until a real VoiceChange key, Supabase migration, and real chat tests have passed.


VOICE CHANGER — CUSTOMER SETTINGS / SAMPLE PREVIEWS / 800 MONEY COINS (2026-11-29)
- Customer Settings contains the Voice Changer ON/OFF toggle, gender selector, saved voice choice, the fixed sample sentence, and a sample-preview player. The sample is generated with VoiceChange TTS and cached privately by voice ID, so repeat previews reuse the saved sample. Generating a new sample uses provider account credits once per voice; it never debits the customer's ADS wallet.
- The selected voice preference syncs to the customer account and applies across chats/devices. Ordinary voice notes remain free. Converted customer voice notes cost exactly 800 purchased Money Coins, deducted only when the customer manually sends the converted preview. Free signup/reward coins cannot be used. Cancellation, conversion failure, preview, and unsent audio do not debit the customer.
- Admins can convert, preview and send voice notes free to the customer. Provider-side credits may still be consumed by conversion jobs; “free” here means no customer wallet charge.
- Apply `20261129230000_voicechange_800_money_coins.sql` after the earlier Voice Changer migrations to restore purchased Money Coin billing. Migration 20261129200000_voicechange_naira79_settings.sql is still needed for the Settings columns and admin voice-send tables/RPC; the new 800-coin migration overrides its customer billing function. Skip 20261129220000_voicechange_naira80_settings.sql if it has not been run; if it was already run, the new migration replaces its incorrect billing function.
- VoiceChange's published API voice schema does not guarantee gender metadata. The application only shows the required seven male and seven female voices when the provider returns explicit gender metadata; it does not invent labels. A live provider-key test is required to confirm that the connected account exposes at least seven voices per gender.
- Both customer and admin conversion endpoints validate the requested voice ID against the live provider catalogue before creating a billable job. The server refuses conversion if the account cannot provide seven explicitly male-labelled and seven explicitly female-labelled voices.

2026-12-04 SUPPLIER WALLET STATE SAFETY ADDITIONS
Three additive SQL migrations are included for refund idempotency and stale supplier-status protection:
- 20261204010000_wallet_refund_idempotency_hardening.sql
- 20261204020000_admin_wallet_supplier_state_hardening.sql
- 20261204030000_rediprofiles_terminal_state_hardening.sql
They must be applied only if missing from the connected Supabase migration history and after their referenced wallet/order tables exist. The changes protect against duplicate refunds and stale status updates after completion. These migrations have not been applied or live-tested in this working copy. Do not run the retired consolidated SQL snapshots or reset the database.

2026-12-04 DAILY SUBSCRIPTION CHECKOUT
The old weekly bank-transfer subscription selector has been replaced in the customer app with 1–14 day Paystack checkout at ₦100/day plus ₦50 Government Charges. The Paystack gross amount is verified server-side against the customer, reference, duration, subscription amount, fee and NGN currency. Access is extended only by the database activation RPC after verification; duplicate webhook/return verification is idempotent. Administrator extensions are separately permission-checked, require a reason, and allow 15–365 days. Administrator locking invalidates only that customer’s active and restricted sessions. Apply `supabase/migrations/20261204040000_daily_subscription_payments.sql` only after confirming the existing customer access, restricted subscription-session, customer and admin-session tables are present. The migration updates both legacy access expiry column names when both exist and preserves existing access rows. The migration has not been applied to live Supabase; do not deploy this checkout until it is applied and tested in the correct project.


PIXABAY VIDEO FEED
The home entertainment feed now uses Pixabay only. Set `PIXABAY_API_KEY` in Netlify environment variables (server-side; do not place it in browser code). Feed queries use Pixabay latest ordering and safe search, prefer the smaller MP4 rendition, and use a 24-hour CDN cache. Categories are Nigerian Comedy, African Comedy, World Comedy, AI Videos and Addictive Drama. Refresh requests bypass cache. The Pixabay source migration updates interaction RPCs to accept Pixabay IDs while preserving existing historical PeerTube interaction rows.

TEXT-TO-VOICE CHAT
A separate Text-to-Voice control is available in chat. It accepts up to 1,200 characters, offers verified voices, generates a preview, allows cancellation, and sends only after the customer taps Send voice message. It is separate from the paid Voice Changer and does not deduct Money Coins. Apply `supabase/migrations/20261204060000_text_to_voice_chat.sql` after the chat foundations and confirm the `aam-social-voice` storage bucket exists. It uses the existing server-side VoiceChange provider connection; the provider may consume its own API credits even though customers are not charged Money Coins. The migration is prepared only and has not been applied to live Supabase.

SUPPLIER TERMINAL-STATE PROTECTION
Apply `supabase/migrations/20261204070000_supplier_terminal_state_hardening.sql` after the NexOTP, DanSMS, and 247Boostr order foundations. It prevents late rejection/failure responses from refunding orders that have already received an OTP or completed/partially delivered service, and ignores stale status downgrades. The migration is additive and not applied to live Supabase.
