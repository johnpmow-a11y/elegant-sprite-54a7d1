# Movie Studio — Claude remote MCP connector

This is the connection guide for using Claude with the existing Movie Studio. It is a remote MCP server, not an All Ads Manager customer-chat integration.

## Connection endpoint

Use the existing public HTTPS MCP endpoint:

`https://extraordinary-choux-e71984.netlify.app/mcp`

The protected-resource metadata endpoint is:

`https://extraordinary-choux-e71984.netlify.app/.well-known/oauth-protected-resource`

Claude connects to remote MCP servers from Anthropic's cloud infrastructure. The server must be publicly reachable over HTTPS on port 443.

## Authentication

The MCP server advertises the Supabase Auth issuer at:

`https://ftwhcqrtmfxdzokmudvu.supabase.co/auth/v1`

The Supabase project must have its OAuth 2.1 server enabled, dynamic client registration enabled for MCP clients, an asymmetric ES256 or RS256 JWT signing key, and its authorization path configured to `/oauth/consent.html`. The existing consent page requires both the user's Supabase sign-in and the existing All Ads Manager administrator password, then binds the admin session to that Supabase user.

Claude's custom connector supports Claude's published OAuth client identity (CIMD) or automatic dynamic client registration (DCR). The exact Claude callback used by a manually registered OAuth client is `https://claude.ai/api/mcp/auth_callback`; prefer Claude's published identity or automatic registration unless the server setup requires a pre-registered client.

## Add the connector in Claude

1. Open Claude → Customize → Connectors.
2. Choose Add custom connector (or Add → Custom → Web, depending on the Claude client).
3. Enter the MCP endpoint above.
4. Choose OAuth sign-in. Use Claude's published identity (recommended) or automatic registration.
5. Complete the Movie Studio consent page. Sign in to the existing Supabase account and confirm the existing administrator login.
6. Enable the Movie Studio connector for the conversation.

Claude's connector interface and exact menu labels can vary by client and account.

## Available capabilities

- List existing Movie Studio projects and inspect a selected project.
- Read existing episode status and readiness.
- Retrieve a short-lived playback link for an already finished episode when requested.
- Create projects or episodes only when explicitly requested by the user.
- Import a screenplay supplied by the user; do not invent story content unless asked.
- Preflight and queue rendering only after explicit user authorization. Queueing requires `confirm_gpu_generation: true`.
- Approve and publish only after the user has completed playback/review and explicitly authorizes the action. Server-side checks remain enforced.

Claude's remote MCP connector uses tool calls. The ChatGPT-specific embedded player UI is not required for Claude. Use `get_movie_episode_playback_link` for an ordinary signed playback URL; it expires and should be treated as private.

## Current verification state (2026-12-09)

- Supabase project is active and healthy.
- Supabase OAuth discovery and JWKS endpoints returned HTTP 200 in live Auth logs at 17:40 UTC. Earlier requests returned `OAuth server is disabled`, so OAuth was enabled after those earlier checks.
- The live `auth.oauth_clients` table currently contains zero clients; no Claude OAuth client registration or authorization-code/token exchange is recorded in the available Auth logs.
- The Movie Studio MCP changes are on the feature branch only. The PR is open and draft; it is not merged or deployed.
- The live database currently has no Movie Studio projects, episodes, or generation jobs. No story or GPU job has been created.
- At code commit `fdc37c4bc8c7e6bbbbcfe0a93b13ac434d9c0e17`, all three GitHub Actions workflows passed: the drama engine suite (119 tests), generator validation, and converter container health plus generated-MP4 decode. The follow-up documentation-only commit does not alter executable code.

A successful code test does not prove that the live Netlify deployment is updated or that Claude has completed an OAuth connection. No deployment is performed by this guide.
