import { getInternalSchedulerSecret, getMovieStudioAppSecret } from './_lib/drama-scheduler-auth.mjs';
const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version'
};
const reply = (statusCode, body, extra = {}) => ({
  statusCode, headers: { ...BASE_HEADERS, ...extra }, body: body === '' ? '' : JSON.stringify(body)
});
const textResult = (text, structuredContent = undefined, meta = undefined) => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
  ...(meta ? { _meta: meta } : {})
});

async function authorized(event) {
  const supplied = String(event.headers?.authorization || event.headers?.Authorization || '').match(/^Bearer\s+(.+)$/i)?.[1] || '';
  if (!supplied) return false;
  // Unit tests may use the internal key; production AI-assistant connections must use OAuth.
  if (process.env.NODE_ENV === 'test') {
    const expected = [process.env.DRAMA_CHATGPT_API_KEY, getInternalSchedulerSecret()]
      .map(value => String(value || '')).filter(value => value.length >= 32);
    return expected.some(value => supplied === value);
  }
  const supabaseUrl = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const publishableKey = String(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!supabaseUrl.startsWith('https://') || !publishableKey || !serviceKey) return false;
  try {
    const authResponse = await fetch(supabaseUrl + '/auth/v1/user', {
      headers: { apikey: publishableKey, Authorization: 'Bearer ' + supplied },
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!authResponse.ok) return false;
    const user = await authResponse.json().catch(() => ({}));
    if (!/^[0-9a-f-]{36}$/i.test(String(user.id || ''))) return false;
    const query = new URLSearchParams({
      select: 'token',
      auth_user_id: 'eq.' + user.id,
      expires_at: 'gt.' + new Date().toISOString(),
      limit: '1'
    });
    const dbHeaders = { apikey: serviceKey, ...(serviceKey.startsWith('sb_secret_') ? {} : { Authorization: 'Bearer ' + serviceKey }) };
    const adminResponse = await fetch(supabaseUrl + '/rest/v1/admin_sessions?' + query.toString(), {
      headers: dbHeaders, cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!adminResponse.ok) return false;
    const sessions = await adminResponse.json().catch(() => []);
    return Array.isArray(sessions) && sessions.length > 0;
  } catch {
    return false;
  }
}

async function callBridge(path, method = 'GET', body = undefined) {
  const base = String(process.env.URL || '').replace(/\/$/, '');
  if (!base.startsWith('https://')) throw new Error('Movie Studio Netlify URL is not configured.');
  // The MCP handler is already OAuth-authenticated. Use its server-only internal
  // scheduler secret for the private bridge so a second manually-entered key is
  // not required in Netlify. Keep the dedicated key as an optional override.
  const key = String(process.env.DRAMA_CHATGPT_API_KEY || getInternalSchedulerSecret() || '');
  if (key.length < 32) throw new Error('Movie Studio internal bridge authentication is not configured.');
  const response = await fetch(base + '/.netlify/functions/drama-chatgpt-bridge' + path, {
    method, headers: { Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', signal: AbortSignal.timeout(25000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Movie Studio request failed.');
  return data;
}

async function callEpisodeAction(action, args) {
  const base = String(process.env.URL || '').replace(/\/$/, '');
  const appSecret = getMovieStudioAppSecret();
  if (!base.startsWith('https://') || appSecret.length < 32) throw new Error('Private Movie Studio app service is not configured.');
  const response = await fetch(base + '/.netlify/functions/drama-episodes', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...args, chatgpt_app_secret: appSecret }),
    cache: 'no-store', signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Episode action failed.');
  return data;
}

const tools = [
  { name:'create_movie_project', description:'Create a project in the existing Movie Studio Episode Library only when the user explicitly requests project creation.', inputSchema:{type:'object',properties:{title:{type:'string',minLength:1,maxLength:160},genre:{type:'string',maxLength:80},logline:{type:'string',maxLength:2000},project_data:{type:'object'}},required:['title'],additionalProperties:false}, annotations:{readOnlyHint:false,destructiveHint:false} },
  { name:'create_movie_episode', description:'Create the next sequential draft episode only when the user explicitly requests episode creation.', inputSchema:{type:'object',properties:{project_id:{type:'string',format:'uuid'},episode_number:{type:'integer',minimum:1,maximum:10000},title:{type:'string',minLength:1,maxLength:160},synopsis:{type:'string',maxLength:3000},release_at:{type:'string',format:'date-time'}},required:['project_id','episode_number','title'],additionalProperties:false}, annotations:{readOnlyHint:false,destructiveHint:false} },
  { name:'import_movie_screenplay', description:'Save a complete user-provided screenplay into the user’s existing Movie Studio. Do not invent or author story content unless the user explicitly asks. Provide all 111 numbered scenes totalling exactly 600 seconds, the character bible and the production bible. This stores the script in the user’s database; it does not call a separate OpenAI screenplay API or start GPU rendering.', inputSchema:{type:'object',properties:{project_id:{type:'string',format:'uuid'},episode_id:{type:'string',format:'uuid'},story_idea:{type:'string',minLength:5,maxLength:12000},screenplay:{type:'object',additionalProperties:true}},required:['project_id','episode_id','story_idea','screenplay'],additionalProperties:false}, annotations:{readOnlyHint:false,destructiveHint:false} },
  { name:'preflight_movie_production', description:'Validate a complete 111-scene, exactly 600-second screenplay against the selected project and episode without starting GPU jobs.', inputSchema:{type:'object',properties:{job_id:{type:'string',format:'uuid'},project_id:{type:'string',format:'uuid'},episode_id:{type:'string',format:'uuid'}},required:['job_id','project_id','episode_id'],additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'queue_movie_production', description:'Submit all validated episode scenes to the existing Movie Studio GPU queue. Only call after the user explicitly approves starting GPU generation; set confirm_gpu_generation to true.', inputSchema:{type:'object',properties:{job_id:{type:'string',format:'uuid'},project_id:{type:'string',format:'uuid'},episode_id:{type:'string',format:'uuid'},confirm_gpu_generation:{type:'boolean'}},required:['job_id','project_id','episode_id','confirm_gpu_generation'],additionalProperties:false}, annotations:{readOnlyHint:false,destructiveHint:false} },
  { name:'list_movie_projects', description:'List existing Movie Studio projects.', inputSchema:{type:'object',properties:{},additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'get_movie_project', description:'Read an existing Movie Studio project, its creative continuity context, and its episode list.', inputSchema:{type:'object',properties:{project_id:{type:'string',format:'uuid'}},required:['project_id'],additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'get_movie_episode_status', description:'Get render progress and readiness for an existing episode.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'}},required:['episode_id'],additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'get_movie_episode_playback_link', description:'When the user asks to watch an already finished episode, return its short-lived signed playback URL. This does not create, render, approve or publish anything.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'}},required:['episode_id'],additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'get_movie_episode_download', description:'Create a short-lived private MP4 download URL when the user explicitly asks to download an already finished episode.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'}},required:['episode_id'],additionalProperties:false}, annotations:{readOnlyHint:true} },
  { name:'promote_movie_continuity', description:'Promote a fully rendered, quality-checked, visually reviewed and administrator-approved episode’s saved screenplay snapshot to canonical series continuity. This does not start GPU work or publish anything.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'}},required:['episode_id'],additionalProperties:false}, annotations:{readOnlyHint:false,destructiveHint:false} },
  { name:'approve_movie_episode', description:'Approve an episode only after the user has actually completed playback and explicitly confirmed quality and visual review. Never claim to have watched or reviewed it on the user’s behalf.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'},playback_verified:{type:'boolean'},quality_check_passed:{type:'boolean'},visual_reviewed:{type:'boolean'}},required:['episode_id','playback_verified','quality_check_passed','visual_reviewed'],additionalProperties:false}, annotations:{destructiveHint:false} },
  { name:'publish_movie_episode', description:'Publish an already approved and fully reviewed episode to the Movie Studio Home feed only after the user explicitly asks to publish it and confirms the action.', inputSchema:{type:'object',properties:{episode_id:{type:'string',format:'uuid'},playback_verified:{type:'boolean'},quality_check_passed:{type:'boolean'},visual_reviewed:{type:'boolean'},confirm_publish:{type:'boolean'}},required:['episode_id','playback_verified','quality_check_passed','visual_reviewed','confirm_publish'],additionalProperties:false}, annotations:{destructiveHint:false} }
];
for (const tool of tools) {
  if (!tool.outputSchema) tool.outputSchema = { type:'object', additionalProperties:true };
  // OAuth policy is advertised in standard MCP tool metadata for compatible clients.
  tool._meta = { ...(tool._meta || {}), securitySchemes:[{ type:'oauth2', scopes:['openid','email','profile'] }] };
}

async function invokeTool(name, args) {
  if (name === 'create_movie_project') return await callBridge('', 'POST', { action:'create_project', ...args });
  if (name === 'create_movie_episode') return await callBridge('', 'POST', {
    action:'create_episode', movie_project_id:args.project_id, episode_number:args.episode_number,
    title:args.title, synopsis:args.synopsis || '', release_at:args.release_at || new Date().toISOString()
  });
  if (name === 'import_movie_screenplay') return await callBridge('', 'POST', { action:'import_screenplay', ...args });
  if (name === 'preflight_movie_production') return await callBridge('', 'POST', { action:'preflight_production', ...args });
  if (name === 'queue_movie_production') {
    if (args.confirm_gpu_generation !== true) throw new Error('GPU rendering requires the user to explicitly confirm before the queue can start.');
    return await callBridge('', 'POST', { action:'queue_production', ...args });
  }
  if (name === 'list_movie_projects') return await callBridge('?projects=1');
  if (name === 'get_movie_project') return await callBridge('?project_id=' + encodeURIComponent(String(args.project_id || '')));
  if (name === 'get_movie_episode_download') {
    const data = await callBridge('?episode_id=' + encodeURIComponent(String(args.episode_id || '')) + '&download=1');
    if (!data.episode?.download_url) throw new Error('The temporary MP4 download could not be prepared. Confirm that the converter service URL and shared secret are configured; streaming playback remains available.');
    return data;
  }
  if (name === 'get_movie_episode_playback_link') {
    const data = await callBridge('?episode_id=' + encodeURIComponent(String(args.episode_id || '')));
    const url = data.episode?.video_url;
    if (!url) throw new Error('This episode is not ready for playback. The finished episode video has not been registered yet.');
    const { video_url: _privateVideoUrl, ...episode } = data.episode;
    return { ok:true, episode, playback_url:url, expires_in_seconds:3600 };
  }
  if (name === 'get_movie_episode_status') {
    const data = await callBridge('?episode_id=' + encodeURIComponent(String(args.episode_id || '')));
    if (name === 'get_movie_episode_status' && data.episode) {
      const { video_url: privateVideoUrl, ...episode } = data.episode;
      return { ...data, episode: { ...episode, video_available: Boolean(privateVideoUrl) } };
    }
    return data;
  }
  if (name === 'promote_movie_continuity') return await callBridge('', 'POST', { action:'promote_canonical_continuity', episode_id:args.episode_id });
  if (name === 'approve_movie_episode') {
    if (args.playback_verified !== true || args.quality_check_passed !== true || args.visual_reviewed !== true) throw new Error('Approval requires completed playback and explicit quality and visual review.');
    const approved = await callEpisodeAction('approve', args);
    try {
      const continuity = await callBridge('', 'POST', { action:'promote_canonical_continuity', episode_id:args.episode_id });
      return { ...approved, continuity };
    } catch (error) {
      return { ...approved, continuity:{ ok:false, error:error.message || 'Canonical continuity promotion is pending.' } };
    }
  }
  if (name === 'publish_movie_episode') {
    if (args.confirm_publish !== true || args.playback_verified !== true || args.quality_check_passed !== true || args.visual_reviewed !== true) throw new Error('Publishing requires explicit confirmation, completed playback, and both review confirmations.');
    return await callEpisodeAction('publish', args);
  }
  throw new Error('Unknown Movie Studio tool.');
}

function rpcResult(id, result) { return { jsonrpc:'2.0', id, result }; }
function rpcError(id, code, message) { return { jsonrpc:'2.0', id, error:{code,message} }; }

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return reply(204, '');
  if (event.httpMethod === 'GET') return reply(405, { error:'This stateless Streamable HTTP endpoint accepts JSON-RPC POST requests only.' }, { 'Allow':'POST, OPTIONS' });
  if (event.httpMethod !== 'POST') return reply(405, { error:'Method not allowed.' });
  const suppliedOrigin = String(event.headers?.origin || event.headers?.Origin || '').trim();
  if (suppliedOrigin) {
    let origin;
    try { origin = new URL(suppliedOrigin).origin; } catch { return reply(403,{error:'Invalid request origin.'}); }
    const configured = String(process.env.MCP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
    const allowed = new Set([
      'https://chatgpt.com',
      'https://chat.openai.com',
      'https://claude.ai',
      'https://www.claude.ai',
      String(process.env.URL || '').replace(/\/$/,''),
      ...configured
    ].filter(value => value.startsWith('https://')));
    if (!allowed.has(origin)) return reply(403,{error:'Request origin is not allowed.'});
  }
  let request;
  try { request = JSON.parse(event.body || '{}'); } catch { return reply(400, { error:'Invalid JSON-RPC body.' }); }
  const id = request.id ?? null;
  const params = request.params || {};
  const protocolVersionHeader = event.headers?.['mcp-protocol-version'] || event.headers?.['MCP-Protocol-Version'] || '';
  const send = (status, body, extra = {}) => reply(status, body, { ...(protocolVersionHeader ? { 'MCP-Protocol-Version': protocolVersionHeader } : {}), ...extra });
  if (!await authorized(event)) {
    const origin = String(process.env.URL || process.env.DEPLOY_PRIME_URL || '').replace(/\/$/, '');
    const metadata = origin + '/.well-known/oauth-protected-resource';
    const challenge = 'Bearer resource_metadata="' + metadata + '", scope="openid email profile"';
    // Standard HTTP 401 challenges allow Claude and other remote MCP clients to start OAuth.
    return send(401, { error:'Supabase OAuth sign-in and an active administrator session are required.' }, {
      'WWW-Authenticate': challenge
    });
  }
  try {
    if (request.jsonrpc !== '2.0' || typeof request.method !== 'string') return send(400, rpcError(id,-32600,'Invalid JSON-RPC request.'));
    if (request.method === 'notifications/initialized' || request.method === 'notifications/cancelled') return send(202, '');
    if (request.method === 'initialize') return send(200, rpcResult(id,{
      protocolVersion: params.protocolVersion || '2025-11-25',
      capabilities:{ tools:{listChanged:false} },
      serverInfo:{name:'movie-studio',version:'1.1.0'},
      instructions:'Connect to the user’s existing Movie Studio. Do not invent or create stories, projects, episodes, screenplays, or rendering jobs unless the user explicitly asks. Use read-only tools to inspect existing projects and episode status. Claude remote MCP connectors support tool calls; use get_movie_episode_playback_link to provide a signed playback link for an already finished episode when requested. GPU queueing, approval, and publishing are consequential and require explicit user authorization plus the server-side safeguards.'
    }), {'MCP-Protocol-Version':params.protocolVersion || '2025-11-25'});
    if (request.method === 'ping') return send(200,rpcResult(id,{}));
    if (request.method === 'tools/list') return send(200,rpcResult(id,{tools}));
    if (request.method === 'tools/call') {
      const name=String(params.name||''); const args=params.arguments||{};
      const result=await invokeTool(name,args);
      if(name==='get_movie_episode_playback_link') {
        const url = String(result.playback_url || '');
        const title = result.episode?.title || 'Movie Studio episode';
        return send(200,rpcResult(id,textResult(
          title + ' is ready to watch. This private playback link expires in about 60 minutes: ' + url,
          result
        )));
      }
      if(name==='get_movie_episode_download') {
        const url = String(result.episode?.download_url || '');
        const filename = result.episode?.download_filename || 'movie-studio-episode.mp4';
        return send(200,rpcResult(id,textResult(
          url ? 'Your requested MP4 download is ready: ' + url : 'The MP4 download URL was not returned.',
          {filename,download_url:url}
        )));
      }
      return send(200,rpcResult(id,textResult(JSON.stringify(result, (key, value) => typeof value === 'string' ? value.replace(/https?:\/\/[^\s"\\]+/g, '[private media URL]') : value),result)));
    }
    return send(200,rpcError(id,-32601,'Method not found.'));
  } catch(error) {
    return send(200,rpcResult(id,{isError:true,content:[{type:'text',text:String(error?.message||'Movie Studio app request failed.').slice(0,1000)}]}));
  }
}
