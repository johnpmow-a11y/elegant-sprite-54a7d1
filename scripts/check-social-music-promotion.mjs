import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ui = read('public/social.js');
const upload = read('netlify/functions/social-promotions.mjs');
const admin = read('netlify/functions/social-promotion-admin.mjs');
const migration = read('supabase/migrations/20261210090000_music_promotion_audio_media.sql');

assert.ok(ui.includes("music?'audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg,audio/webm'"), 'Music picker accepts iPhone M4A MIME');
assert.ok(ui.includes("'audio/x-m4a'"), 'Customer upload validation accepts iPhone M4A MIME');
assert.ok(ui.includes("mediaType=type==='music'?'audio':'image'"), 'Music Promotion selects audio media');
assert.ok(ui.includes("action:'sign_upload'") && ui.includes("action:'create'"), 'Customer flow signs upload and submits the promotion');
assert.ok(upload.includes("'audio/x-m4a':'m4a'"), 'Upload function maps iPhone M4A MIME to .m4a');
assert.ok(upload.includes("'audio/x-m4a'"), 'Upload verification accepts iPhone M4A MIME');
assert.ok(upload.includes('p_media_type:mediaType'), 'RPC receives media type');
assert.ok(migration.includes('add column if not exists media_type text not null default \'image\''), 'Migration adds backward-compatible media_type');
assert.ok(migration.includes("v_type='music' and v_media_type<>'audio'"), 'Database requires audio for Music Promotion');
assert.ok(migration.includes("v_type<>'music' and v_media_type<>'image'"), 'Database keeps other promotions image-only');
assert.ok(migration.includes("v_path !~* '\\\\.(mp3|m4a|aac|wav|ogg|webm)$'"), 'Database allows supported audio extensions');
assert.ok(admin.includes("media_type:x.media_type||'image'"), 'Admin review receives media type');
assert.ok(ui.includes("p.media_type==='audio'?'<audio"), 'Admin review renders an audio player');
assert.ok(ui.includes("p.media_type==='audio'?'<audio"), 'Admin review renders an audio player');
assert.ok(ui.includes('alt=\\\'Advert picture\\\''), 'Customer promotion list retains its picture fallback alongside audio previews');

console.log('Music Promotion upload, iPhone M4A MIME, database validation and admin audio preview contracts passed.');
