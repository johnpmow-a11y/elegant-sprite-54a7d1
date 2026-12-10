-- Add Claude as the built-in Movie Studio chat provider.
begin;
alter table public.aam_ai_studio_provider_secrets
  drop constraint if exists aam_ai_studio_provider_secrets_provider_check;
alter table public.aam_ai_studio_provider_secrets
  add constraint aam_ai_studio_provider_secrets_provider_check
  check (provider in ('genflo', 'fal', 'openai', 'anthropic'));
commit;
