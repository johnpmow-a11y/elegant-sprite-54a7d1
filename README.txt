ALL ADS MANAGER — PROJECT NOTES

This file is a short project overview. The active deployment target is Netlify; use DEPLOYMENT_README.txt and SUPABASE_MIGRATIONS_ORDER.txt. FLY_DEPLOYMENT_README.txt is legacy reference only. Keep the existing Supabase project and customer data.

BRAND AND CUSTOMER ACCOUNTS
- Product name: All Ads Manager. Customer-facing service labels use ADS, not “demo”.
- Customer login remains username/name plus a four-digit code. Email is not the login credential; a registered email address is used for customer-controlled code recovery and account communications.
- The existing Supabase customer/admin session model is retained. Do not replace it with Supabase Auth or change the working login flow.
- Existing customer history, administrator messages, support inbox, gift delivery, consignment jobs, ready-made account orders, and service modules are retained.
- The legacy browser storage key businessTools_demo_v1 is intentionally retained internally to protect existing browser-side data. It is not a customer-facing brand.

WALLET AND PAYMENTS
- Add Funds accepts NGN 100 through NGN 3,000,000.
- Service-payment checkout now calls the server-side Paystack initializer immediately; network requests have bounded timeouts.
- Card details are entered only on Paystack. Do not collect or store card numbers, CVV, PIN, OTP, or 2FA codes in this application.
- Paystack webhook and wallet-credit logic remain server-side. A flat ₦50 Paystack fee is added to each supported payment path; the amount credited/service value remains separate. Minimum Money Coin purchase is ₦100. New social signups receive 10 Free Coins; existing balances are preserved. Keep the existing live Paystack and Netlify settings.
- Customer wallet withdrawals are disabled. Do not apply the historical 20261113_wallet_withdrawals.sql migration.
- Do not describe live settlement as verified unless it has been tested against the live Paystack dashboard and deployed Netlify site.

CUSTOMER SECURITY
- Username-only code reset is disabled because a username alone does not prove account ownership.
- Customers recover their four-digit code through the registered email address using a time-limited six-digit code, as described in DEPLOYMENT_README.txt.
- The administrator cannot reset customer codes through an admin reset control or RPC. Do not restore username-only code changes.

NEXOTP AND OTHER SERVICES
- NexOTP is SMS Provider 1. DanSMS is SMS Provider 2; Retroster SMS is tracked separately and is not enabled until its own endpoint/authentication and Naira pricing are verified. 247Boostr is Individual Number Provider 3. API keys stay server-side in Netlify.
- NexOTP catalogues and orders are handled by Netlify functions; the key is never exposed in the browser.
- Customer prices show only the final NGN price. Country markups are USA +₦1,900, Canada +₦1,500, UK +₦1,950 and all other countries +₦1,950.
- NexOTP supports short-term US numbers, 30-day US numbers and other-country short-term services as returned by its live catalogue. DanSMS Telegram activation code supports the generic getNumber/getStatus/STATUS_OK/setStatus(6) flow, but Telegram purchase stays disabled until an approved Naira price exists. Shadow OTP temporary email is fixed at ₦800; listings are disabled if supplier cost exceeds that price.
- Customer-facing prices show only the final amount; the markup is never displayed separately.

ADDITIONAL DASHBOARD / SERVICE FEATURES
- Dashboard robot graphic: robot holding a spanner with Instagram, TikTok, YouTube, Facebook and X logos around it.
- Professional Working Pictures: multiple admin-uploaded pictures per batch; customer price ₦14,100 per picture.
- Consignment Box Video order queue, Car Key Designs under the separate Tools button, Social Creator admin controls, Locker Card, gift cards, international gift delivery, pizza delivery/tracking and customer support remain in the project.

MEDIA TOOLS
- Customer-facing labels contain no “AI” wording. Order prices: Clothes Changer ₦800, Swap Face ₦3,950, Text to Image ₦300/image, Image to Video ₦10,000, Kissing Image ₦500. These are manual admin-fulfilment queues; no paid image/video API is required. Swap Face/Kissing Image require consent confirmations. Clothes Changer keeps the person fully clothed. A Clothes Remover/undressing tool is not included.

CALLING AND CHAT
- Audio/video calls use native WebRTC with Supabase signalling; the app can use Metered Open Relay TURN only when METERED_APP_NAME and METERED_TURN_API_KEY are configured for an approved free/no-cost tier. No LiveKit calling provider is used; the app uses the existing WebRTC RTCPeerConnection path. Historical Supabase migration filenames containing “livekit” are legacy names only; the consolidated ALL_ADS_MANAGER_CALLS_SETUP.sql bundle is retired and must not be executed. Platform-managed community groups are removed while customer-owned group conversations remain. The Status viewer advances every 15 seconds, including video, and supports paginated lists beyond 50 items. The post/status sound picker searches Audius and Internet Archive together with licence filtering and attribution. The profile ID is an 11-digit phone-shaped app ID; old IDs remain searchable.
- The private chat includes full-screen mobile layout, typing indicators, read receipts, voice notes, media attachments, long-press message actions and persistent reactions. The separate Tools service-dashboard button remains outside the five-item Home/Status/Post/Inbox/Profile bottom navigation. DanSMS uses a global 60-requests/minute guard and a minimum three-second per-order OTP status-check interval. Apply the additional chat migrations listed in DEPLOYMENT_README.txt before relying on the corresponding database-backed features.

EMAIL
- Existing email-sending code and configuration are preserved; this provider update does not modify the mail transport.
- Only visible sender name, subject and message branding may be updated. Do not replace the working email configuration.

READY-MADE ACCOUNTS
- The ready-made account catalogue combines Account Supplier 1 (Rediprofiles) and Account Supplier 2 (247Boostr). 247Boostr also provides the Social Media Growth page and Individual Number 3 activation/rental page. Customer orders debit the customer wallet, reconcile supplier status and refund definite supplier failures. The 247Boostr supplier wallet must be funded separately.
- Retail additions for 247Boostr accounts are Instagram +₦2,500; TikTok +₦3,800; YouTube +₦3,800; Facebook +₦4,500; X/Twitter +₦3,500; Gmail/Outlook/Telegram +₦1,000. Growth order fees are Instagram +₦800; TikTok/YouTube +₦1,000; Facebook +₦2,000; X/Twitter +₦1,100; other services +₦500. Individual Number 1 is NexOTP; Individual Number 2 is DanSMS; Individual Number 3 is 247Boostr and adds +₦2,000 per activation or rental. Unlisted account categories and Supplier 2 VPN listings are not purchasable until their retail markups are explicitly approved; no default markup is guessed. Growth markup is a fixed fee per order, not per unit.
- Actual profile photos and account metadata can only be displayed when supplied by the provider. Out-of-stock or unconfirmed-stock listings are disabled and return when the live catalogue confirms stock. VPN products have a separate customer page; DanSMS VPN products and eSIM are not enabled until their provider catalogues/prices are verified.

DEPLOYMENT AND VERIFICATION
- Deploy the complete project root, including public/, netlify/functions/, package.json, netlify.toml, and supabase/ files. Do not upload only public/ because server functions are required.
- Keep existing Netlify environment variables and secrets. Never put service-role keys, Paystack secret keys, Gmail app passwords, or supplier API keys in browser code.
- Repository source changes do not automatically apply SQL to Supabase or deploy to Netlify. Use SUPABASE_MIGRATIONS_ORDER.txt as the complete migration inventory, compare it with the connected project, and apply only missing migrations. Do not run the historical wallet-withdrawal migration or the pending WebAuthn migration without explicit authorization.
- GitHub Actions checks JavaScript syntax and packages the project. A successful source build does not prove the live Netlify, Supabase, Paystack, Gmail, push-notification or supplier systems work; those require deployment and live checks.
