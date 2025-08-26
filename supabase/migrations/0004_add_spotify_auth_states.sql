-- Migration: Add spotify_auth_states table for OAuth state verification
-- This table stores temporary state parameters during Spotify OAuth flow

-- Create the spotify_auth_states table
CREATE TABLE IF NOT EXISTS public.spotify_auth_states (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    state TEXT NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Create index on state for fast lookups
CREATE INDEX IF NOT EXISTS idx_spotify_auth_states_state ON public.spotify_auth_states(state);

-- Create index on user_id for cleanup operations
CREATE INDEX IF NOT EXISTS idx_spotify_auth_states_user_id ON public.spotify_auth_states(user_id);

-- Create index on expires_at for cleanup of expired states
CREATE INDEX IF NOT EXISTS idx_spotify_auth_states_expires_at ON public.spotify_auth_states(expires_at);

-- Set up RLS policies
ALTER TABLE public.spotify_auth_states ENABLE ROW LEVEL SECURITY;

-- Policy: Users can only see their own auth states
DROP POLICY IF EXISTS spotify_auth_states_owner_r ON public.spotify_auth_states;
CREATE POLICY spotify_auth_states_owner_r ON public.spotify_auth_states
    FOR SELECT USING (auth.uid() = user_id);

-- Policy: Users can only insert their own auth states
DROP POLICY IF EXISTS spotify_auth_states_owner_i ON public.spotify_auth_states;
CREATE POLICY spotify_auth_states_owner_i ON public.spotify_auth_states
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Policy: Users can only delete their own auth states
DROP POLICY IF EXISTS spotify_auth_states_owner_d ON public.spotify_auth_states;
CREATE POLICY spotify_auth_states_owner_d ON public.spotify_auth_states
    FOR DELETE USING (auth.uid() = user_id);

-- Create a function to clean up expired states (optional, can be called periodically)
CREATE OR REPLACE FUNCTION cleanup_expired_spotify_states()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.spotify_auth_states 
    WHERE expires_at < NOW();
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission on the cleanup function
GRANT EXECUTE ON FUNCTION cleanup_expired_spotify_states() TO authenticated;
