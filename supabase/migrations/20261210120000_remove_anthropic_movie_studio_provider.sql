-- Remove the Anthropic provider option from Movie Studio settings.
-- Existing Studio providers (Genflo, Fal and OpenAI) remain unchanged.
begin;
alter table public.aam_ai_studio_provider_secrets
  drop constraint if exists aam_ai_studio_provider_secrets_provider_check;
alter table public.aam_ai_studio_provider_secrets
  add constraint aam_ai_studio_provider_secrets_provider_check
  check (provider in ('genflo', 'fal', 'openai'));
commit;
