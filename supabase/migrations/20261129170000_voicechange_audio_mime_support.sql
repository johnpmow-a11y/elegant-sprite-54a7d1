begin;
update storage.buckets set allowed_mime_types=array['video/mp4','video/quicktime','video/webm','image/jpeg','image/png','image/webp','audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/flac']::text[] where id='aam-social-voice';
commit;
