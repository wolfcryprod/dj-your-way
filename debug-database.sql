-- Debug Database State
-- Run this in your Supabase SQL Editor to see what's happening

-- 1. Check what's in the djs table
SELECT 
    id,
    name,
    email,
    created_at,
    spotify_user_id IS NOT NULL as has_spotify
FROM public.djs
ORDER BY created_at DESC;

-- 2. Check what's in the sessions table
SELECT 
    id,
    name,
    dj_id,
    is_live,
    created_at,
    spotify_playlist_id IS NOT NULL as has_playlist
FROM public.sessions
ORDER BY created_at DESC;

-- 3. Check if there are orphaned sessions (sessions with non-existent DJs)
SELECT 
    s.id as session_id,
    s.name as session_name,
    s.dj_id,
    s.is_live,
    CASE 
        WHEN d.id IS NULL THEN 'ORPHANED - DJ NOT FOUND'
        ELSE 'VALID - DJ EXISTS'
    END as status
FROM public.sessions s
LEFT JOIN public.djs d ON s.dj_id = d.id
ORDER BY s.created_at DESC;

-- 4. Check the specific session that's failing
SELECT 
    s.id as session_id,
    s.name as session_name,
    s.dj_id,
    s.is_live,
    d.id as dj_exists,
    d.name as dj_name
FROM public.sessions s
LEFT JOIN public.djs d ON s.dj_id = d.id
WHERE s.id = '615b3e95-8900-4695-8a56-53b176d7fd6d';

