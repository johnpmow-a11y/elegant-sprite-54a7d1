# All Ads Manager Studio Integration Audit

**Checked:** 8 December 2026  
**Repository:** `johnpmow-a11y/elegant-sprite-54a7d1`  
**Working branch:** `feat/movie-studio-chatgpt-integration`  
**Pull request:** #1

## Scope

This audit joins the existing Movie Studio production engine with the earlier All Ads Manager AI Studio admin monitor, encrypted provider settings, and customer workspace. It does not create a second movie-generation pipeline.

## What is now present together on this branch

- Existing International Movie Studio inside the All Ads Manager Admin Dashboard.
- Existing project/episode library, screenplay generation and revision, character bibles, scene queue, opening-frame approval, audio mix, episode assembly, quality review, and the embedded ChatGPT episode player.
- Existing remote GPU worker heartbeat and ComfyUI status monitoring.
- Exact all-time scene-job counts via a service-role-only database function.
- An admin queue distribution chart based on those exact counts, plus the existing measured-capacity panel.
- The 111-scene screenplay request uses an asynchronous job flow: authenticated start endpoint, single-claim Netlify background worker, and authenticated status polling. This avoids relying on a synchronous Netlify request for a multi-minute screenplay response. The admin job list omits the stored request body and full screenplay result; the dedicated status endpoint returns the completed screenplay to the current admin session.
- AI Studio admin job monitor that includes both generic Movie/Photo Studio registry jobs and the existing Movie Studio scene queue.
- Admin-only encrypted OpenAI/Genflo/Fal provider-key management.
- Customer AI Studio page dedicated to Photo Editor only. Movie Studio remains inside the existing Admin Dashboard and is not exposed as a separate customer Movie brief app.

## Important implementation distinctions

- The customer AI Studio page is Photo Editor only. It securely uploads the source photo and creates a paid service order through the existing Paystack flow; no separate customer Movie brief tab is retained.
- Existing customer authentication is Supabase RPC-based: `bt_customer_login` / `create_customer` create `customer_sessions` tokens, and `bt_customer_get` validates the token and current account-access state. The customer page's `sessionStorage` check is only a UI guard; any future server-side Studio endpoint must validate the token against `customer_sessions` and enforce `bt_customer_access` server-side.
- The Admin Dashboard’s optional background screenplay endpoint can use the encrypted OpenAI key from Admin → AI Studio Provider Keys, with the existing `OPENAI_API_KEY` server environment variable as fallback. The ChatGPT MCP app now imports the screenplay written in the conversation and does not make a separate OpenAI API screenplay-generation call. Scene rendering remains a separate local/remote ComfyUI GPU queue.
- Genflo's published API documentation exposes task creation and task-status retrieval, but no account-credit balance endpoint. The customer preflight therefore verifies that the API key is accepted; it cannot verify remaining credits. A task creation can still fail with HTTP 402 (`insufficient_credits`), and every accepted POST is billable. Do not present the key check as a balance check or claim automated 10/5-credit alerts until a trustworthy balance source exists.
- The provider-key panel stores OpenAI/Genflo/Fal credentials encrypted at rest. `drama-screenplay-ai.mjs` prefers the encrypted OpenAI key for screenplay generation and falls back to the existing `OPENAI_API_KEY` server environment variable. `media-edit-orders.mjs` decrypts and consumes the Genflo key for paid AI Photo Editor jobs (`qwen-0925-image`) and the existing picture-to-video service. The Movie Studio scene worker does not consume those saved keys; it uses its existing ComfyUI workflow and worker configuration. Fal credentials are stored but are not consumed by these two production paths.
- The generic job registry and the Movie Studio scene queue remain separate database tables. The admin monitor now displays both without duplicating or replacing either queue.
- Customer photo editing is a real, admin-triggered paid Genflo workflow, not an instant customer-side generation. After Paystack confirms payment, an administrator opens Photo & Video Editing Orders, starts one Genflo task, refreshes its status, reviews the result, and uploads it to private storage/customer History. A saved brief or paid order alone is not a completed edit.

## Database migrations added to this branch

1. `20261208090000_aam_ai_studio_job_registry.sql`
2. `20261208120000_aam_ai_studio_provider_secrets.sql`
3. `20261208160000_aam_drama_queue_counts_and_permissions.sql`
4. `20261208170000_aam_ai_studio_openai_provider.sql`

These migrations are source-controlled. A later direct verification pass applied the AI Studio job-registry, provider-secret, OpenAI-provider allow-list and queue-count/permissions migrations to the existing live Supabase project. Both AI Studio tables were verified with RLS enabled and no direct browser-role access. The job registry and provider-secret table currently contain zero rows; no provider key is stored in either table. The provider allow-list now includes `openai` for the Movie Studio screenplay endpoint.

## Live Supabase observations from the inspection

- The Movie Studio tables and prior migrations existed in the connected Supabase project.
- No movie projects, episodes, scene jobs, or persisted worker heartbeat records were present at inspection time. Important heartbeat distinction: the Kaggle notebook's Supabase preflight explicitly inserts a temporary `kaggle-preflight-*` row with status `stopped` to prove write permission, then deletes that row immediately. An empty table after that preflight is expected and does not mean the heartbeat mechanism or heartbeat-write permission is absent. The production worker has a separate persistent heartbeat: it writes `active` at startup and every 10 seconds, then writes `stopped` on shutdown.
- The engine pause control was not paused.
- The private `aam-social-media` bucket existed and contained 8 objects (approximately 15.25 MB).
- The generic AI Studio job registry and provider-secret tables are now present in the live database with RLS enabled. Both currently contain zero rows.

## Production blockers still requiring real verification

1. The persisted remote-worker table was empty at the time of the latest database query. This is distinct from the successful temporary heartbeat-write preflight described above. A production worker session is verified by its persistent `active` row and ComfyUI reachability, not by the temporary preflight row.
2. No real scene render or complete assembled episode was recorded in the live database at inspection time.
3. Capacity remains unmeasured until successful real 10-second renders exist.
4. Dialogue generation supports Kokoro's eight language families plus the optional local 9jaLingo path for Hausa, Igbo, Yoruba and Nigerian Pidgin. The worker can install 9jaLingo assets on demand and releases ComfyUI models before Nigerian-language TTS to protect VRAM. The 9jaLingo GPU smoke test and native-speaker quality review have not yet been completed. Other languages without one of these voice families can be understood by the screenplay AI, but are not yet supported as spoken TTS output.
5. The screenplay AI is explicitly prompted to write `subtitle_text` in the requested subtitle language, including translations when it differs from spoken dialogue. The local TTS engine does not run a separate translation model; if a line omits `subtitle_text`, the finalizer falls back to the spoken words, so translated captions must be checked in the generated screenplay.
6. The customer-side Photo Editor is wired to the existing paid Genflo endpoint and private result workflow. No successful Genflo task or customer output has been recorded in the live database.
7. The encrypted OpenAI key is consumed by the screenplay endpoint when configured, with `OPENAI_API_KEY` retained as a fallback. The Genflo key is consumed by the paid Photo Editor endpoint. The Movie Studio ComfyUI worker remains independent. Fal is stored but is not currently consumed by these paths.
8. The Admin Studio registry/provider migrations and Movie Studio queue-count/permissions migration have since been applied and verified in Supabase.

## Safety and deployment state

- No paid image/video provider generation was started.
- No customer coins were charged.
- No GPU worker was started.
- The AI Studio job-registry, provider-secrets, OpenAI-provider allow-list and queue-count/permissions migrations were applied directly to the existing Supabase project after schema review; no data rows were inserted.
- No PR was merged.
- No Netlify or Render deployment was performed.

The branch remains a draft for review. A successful static test suite is not proof of a live GPU render; a real end-to-end render and playback check remain necessary.

## Latest known hosting checks — 8 December 2026

Read-only requests were made to the latest known Netlify site (`extraordinary-choux-e71984.netlify.app`) and the Fly app URL included in the uploaded 7 December package (`loquacious-dango-7cb543.fly.dev`). Both root URLs returned the All Ads Manager landing page. On the Netlify site, `/.netlify/functions/media-edit-orders` returned HTTP 401 without a session, confirming that protected endpoint is present; `/ai-studio.html`, `/.netlify/functions/drama-generation-jobs`, `/.netlify/functions/admin-ai-studio-jobs`, `/.netlify/functions/admin-ai-studio-provider-secrets`, and the new `drama-screenplay-ai-start`, `drama-screenplay-ai-background`, and `drama-screenplay-ai-status` routes returned 404. On the Fly URL, `/_healthz` and the Movie Studio/AI Studio routes returned 404. This indicates the currently observed deployments do not yet contain the complete PR #7 branch. No deployment or authenticated account access was attempted.


## Updated verification — 9 December 2026

### GitHub source and deployment boundary

- Current integration branch: `feat/movie-studio-chatgpt-integration`.
- Current branch HEAD: `dd1c57a3fbe286f7e20a005bbf7fa97627a90acc` (documentation refresh). The code commit `d93e7629ee1ddfc5eb7342823f94a9440c7c2db7` has the passing CI runs listed below.
- Repository `main` remains at `b6f1d9d0e683f61d1d2450a365abeb4f4e5623e5`; the integration branch is 117 commits ahead and has no commits behind.
- The current draft pull request is #1, titled `[skip netlify] Add Movie Studio and ChatGPT integration`. It remains open and unmerged. The PR explicitly retains `[skip netlify]` to prevent branch deploy previews/builds.
- The production `main` branch does not contain `public/ai-movie-studio.html`, `public/drama-video-studio.html`, `netlify/functions/movie-studio-mcp.mjs`, `netlify/functions/drama-generation-jobs.mjs`, or `netlify/functions/drama-episodes.mjs`. The integration source is therefore not yet in the production branch. No merge or deployment was performed.
- GitHub Actions on the current integration HEAD completed successfully: Drama engine static checks (run 102), Drama generator validation (run 101), and Drama converter checks (run 106). The converter workflow built its container, checked the health endpoint, and fully decoded a synthetic MP4 with audio. These are source/CI checks, not a live GPU render.

### Current Supabase verification

- Project `ftwhcqrtmfxdzokmudvu` is `ACTIVE_HEALTHY`.
- The 24 Movie Studio / AI Studio / OAuth / HLS migrations are applied, including `20261209080424_movie_studio_mcp_oauth_admin_binding` and `20261209155709_aam_movie_studio_hls_storage_mime_types`.
- The engine control row is not paused.
- Current rows: 0 movie projects, 0 episodes, 0 scene-generation jobs, 0 persisted worker-heartbeat records, 0 AI Studio jobs, 0 encrypted provider-secret records, 0 opening frames and 0 episode deliveries.
- Storage contains no Movie Studio MP4 episode, HLS playlist or HLS segment. The one previously observed MP4 is an older status video, not an episode.
- RLS is enabled on the Studio tables. The six Movie Studio RPC functions inspected are not executable by `anon` or `authenticated`; the queue and private records are accessed through server-side service-role functions.
- Supabase's current checks report no critical issues. Security warnings remain on older public-schema SECURITY DEFINER functions and leaked-password protection; those broad legacy warnings were not changed during this Movie Studio work.

### Kaggle heartbeat and worker interpretation

- The saved GitHub notebook contains no execution outputs; it cannot establish the state of the user's live Kaggle editor/session.
- The notebook preflight cell performs a real service-role POST to `aam_drama_worker_heartbeats`, checks the response, and then DELETEs its unique temporary `kaggle-preflight-*` row. This is a successful heartbeat permission test and deliberately leaves no row behind.
- The production worker uses worker ID `kaggle-movie-studio-session`, sends an initial remote `active` heartbeat and refreshes it every 10 seconds, and attempts to publish `stopped` when it exits. It also maintains a separate local heartbeat file. Do not confuse the temporary preflight, local file, Render polling, and persistent remote-worker row.
- The GitHub notebook defaults both `ENABLE_GPU_SETUP_AND_SMOKE_TESTS` and `ENABLE_DRAMA_QUEUE_WORKER` to `False` for safety. The user has separately reported enabling the switches in the live Kaggle notebook; the saved GitHub notebook does not prove or disprove those live editor changes.
- No verified output in the saved GitHub notebook proves that a production scene was claimed, generated, uploaded, assembled into an exact 600-second episode, or played back from private storage.

### ChatGPT connection

- The MCP server is routed at `/mcp` and uses Supabase OAuth plus an existing, unexpired admin session bound to the authenticated Supabase user. The server does not accept the test-only bearer-secret path in production.
- The OAuth binding migration is applied, but the current database query found zero active OAuth-bound admin sessions. That is an authorization state, not a missing MCP source-code endpoint.
- OpenAI's current documentation says custom MCP server connections are available to ChatGPT Business and Enterprise/Edu workspaces on the web, and cannot be created on mobile. The user's current personal Free/mobile account cannot create this custom MCP connection.

### Remaining end-to-end proof

The next true production milestone is not another source-code check. It is one authorized live worker session against the deployed branch, followed by evidence for: persistent worker heartbeat with ComfyUI reachable; one approved scene job claimed; scene video and dialogue audio generated; scene uploaded privately; all 111 scenes completed; exact 600-second episode assembled; final MP4/HLS stored; signed playback opened and fully decoded on the target iPhone. No deployment, paid generation job, or new worker session was started during this audit.
