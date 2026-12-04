begin;
create table if not exists public.aam_voicechange_voice_previews(
 voice_id text primary key,
 provider_job_id text not null,
 status text not null default 'processing' check(status in('processing','ready','failed')),
 audio_path text,
 updated_at timestamptz not null default now()
);
alter table public.aam_voicechange_voice_previews enable row level security;
revoke all on public.aam_voicechange_voice_previews from public,anon,authenticated;
grant all on public.aam_voicechange_voice_previews to service_role;
commit;
