-- Add Spotify integration to DJ Your Way
-- Migration: 0003_add_spotify_integration.sql

-- 1. Extend DJs table with Spotify fields
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'djs' AND column_name = 'spotify_user_id') THEN
        ALTER TABLE public.djs ADD COLUMN spotify_user_id text;
    END IF;
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'djs' AND column_name = 'spotify_access_token') THEN
        ALTER TABLE public.djs ADD COLUMN spotify_access_token text;
    END IF;
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'djs' AND column_name = 'spotify_refresh_token') THEN
        ALTER TABLE public.djs ADD COLUMN spotify_refresh_token text;
    END IF;
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'djs' AND column_name = 'spotify_token_expires_at') THEN
        ALTER TABLE public.djs ADD COLUMN spotify_token_expires_at timestamptz;
    END IF;
END $$;

-- Add index for Spotify user ID lookups
CREATE INDEX IF NOT EXISTS djs_spotify_user_id_idx ON public.djs(spotify_user_id);

-- 2. Extend Sessions table with Spotify playlist field
-- Note: is_live column already exists from previous migration
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'sessions' AND column_name = 'spotify_playlist_id') THEN
        ALTER TABLE public.sessions ADD COLUMN spotify_playlist_id text;
    END IF;
END $$;

-- Add index for Spotify playlist lookups
CREATE INDEX IF NOT EXISTS sessions_spotify_playlist_id_idx ON public.sessions(spotify_playlist_id);

-- 3. Extend SongRequests table with Spotify track URI
-- Note: guest_name and session_id already exist from previous migration
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM information_schema.columns WHERE table_name = 'requests' AND column_name = 'track_uri') THEN
        ALTER TABLE public.requests ADD COLUMN track_uri text;
    END IF;
END $$;

-- Add index for Spotify track URI lookups
CREATE INDEX IF NOT EXISTS requests_track_uri_idx ON public.requests(track_uri);

-- 4. Add Spotify-specific RLS policies
-- Allow DJs to manage their own Spotify tokens
DROP POLICY IF EXISTS "DJs can manage their own Spotify tokens" ON public.djs;
CREATE POLICY "DJs can manage their own Spotify tokens" ON public.djs
FOR UPDATE USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Allow DJs to manage their own Spotify playlists
DROP POLICY IF EXISTS "DJs can manage their own Spotify playlists" ON public.sessions;
CREATE POLICY "DJs can manage their own Spotify playlists" ON public.sessions
FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM public.djs 
    WHERE djs.id = sessions.dj_id 
    AND djs.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.djs 
    WHERE djs.id = sessions.dj_id 
    AND djs.user_id = auth.uid()
  )
);

-- 5. Add validation constraints
-- Ensure Spotify user ID is unique per DJ
ALTER TABLE public.djs 
DROP CONSTRAINT IF EXISTS djs_spotify_user_id_unique;
ALTER TABLE public.djs 
ADD CONSTRAINT djs_spotify_user_id_unique 
UNIQUE (spotify_user_id);

-- Ensure track URI follows Spotify format (spotify:track:...)
ALTER TABLE public.requests 
DROP CONSTRAINT IF EXISTS requests_track_uri_format;
ALTER TABLE public.requests 
ADD CONSTRAINT requests_track_uri_format 
CHECK (track_uri IS NULL OR track_uri LIKE 'spotify:track:%');

-- 6. Update existing data (if any) to have default values
UPDATE public.djs 
SET 
  spotify_user_id = NULL,
  spotify_access_token = NULL,
  spotify_refresh_token = NULL,
  spotify_token_expires_at = NULL
WHERE spotify_user_id IS NULL;

UPDATE public.sessions 
SET spotify_playlist_id = NULL
WHERE spotify_playlist_id IS NULL;

UPDATE public.requests 
SET track_uri = NULL
WHERE track_uri IS NULL;

-- 7. Add comments for documentation
COMMENT ON COLUMN public.djs.spotify_user_id IS 'Spotify user ID for API integration';
COMMENT ON COLUMN public.djs.spotify_access_token IS 'OAuth access token for Spotify API calls';
COMMENT ON COLUMN public.djs.spotify_refresh_token IS 'OAuth refresh token for renewing access';
COMMENT ON COLUMN public.djs.spotify_token_expires_at IS 'When the access token expires';
COMMENT ON COLUMN public.sessions.spotify_playlist_id IS 'Spotify playlist ID for the session';
COMMENT ON COLUMN public.requests.track_uri IS 'Spotify track URI (spotify:track:...)';

-- 8. Verify the migration
SELECT 
  'Migration completed successfully!' as status,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'djs' AND column_name LIKE 'spotify%') as spotify_dj_columns,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'sessions' AND column_name LIKE 'spotify%') as spotify_session_columns,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_name = 'requests' AND column_name LIKE 'spotify%') as spotify_request_columns;
