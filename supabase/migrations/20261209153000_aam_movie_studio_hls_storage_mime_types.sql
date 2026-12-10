-- Allow private HLS media objects in the existing Movie Studio Supabase bucket.
-- The bucket remains private; only the server-side service role uploads these objects.
UPDATE storage.buckets AS bucket
SET allowed_mime_types = (
  SELECT array_agg(DISTINCT mime_type ORDER BY mime_type)
  FROM unnest(
    COALESCE(bucket.allowed_mime_types, ARRAY[]::text[])
    || ARRAY[
      'video/mp2t',
      'application/vnd.apple.mpegurl',
      'text/vtt'
    ]::text[]
  ) AS mime_type
)
WHERE bucket.id = 'aam-social-media';
