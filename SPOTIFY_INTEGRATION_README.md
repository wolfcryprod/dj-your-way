# 🎵 Spotify Integration for DJ Your Way

## 📋 Overview

This document outlines the database schema changes made to support Spotify integration in the **DJ Your Way** platform. The changes extend the existing schema to allow DJs to connect their Spotify accounts and manage playlists for their sessions.

## 🗄️ Database Schema Changes

### Migration File: `0003_add_spotify_integration.sql`

Run this migration in your Supabase SQL Editor to add Spotify support to your database.

## 📊 Updated Tables

### 1. **DJs Table** (`public.djs`)

**New Fields Added:**
- `spotify_user_id` (text, nullable) - Unique Spotify user identifier
- `spotify_access_token` (text, nullable) - OAuth access token for API calls
- `spotify_refresh_token` (text, nullable) - OAuth refresh token for token renewal
- `spotify_token_expires_at` (timestamptz, nullable) - Token expiration timestamp

**Indexes Added:**
- `djs_spotify_user_id_idx` - For efficient Spotify user ID lookups

**Constraints Added:**
- `djs_spotify_user_id_unique` - Ensures unique Spotify user ID per DJ

### 2. **Sessions Table** (`public.sessions`)

**New Fields Added:**
- `spotify_playlist_id` (text, nullable) - Spotify playlist ID for the session

**Indexes Added:**
- `sessions_spotify_playlist_id_idx` - For efficient playlist lookups

**Note:** `is_live` column already existed from previous migrations

### 3. **Song Requests Table** (`public.requests`)

**New Fields Added:**
- `track_uri` (text, nullable) - Spotify track URI (format: `spotify:track:...`)

**Indexes Added:**
- `requests_track_uri_idx` - For efficient track URI lookups

**Constraints Added:**
- `requests_track_uri_format` - Ensures track URI follows Spotify format

## 🔐 Security & RLS Policies

### New RLS Policies Added:

1. **DJs can manage their own Spotify tokens**
   - Allows DJs to update their Spotify credentials
   - Restricted to authenticated user's own profile

2. **DJs can manage their own Spotify playlists**
   - Allows DJs to update session playlist IDs
   - Restricted to sessions owned by the authenticated DJ

## 🎯 TypeScript Type Updates

### Updated Type Definitions:

```typescript
// DJ Profile with Spotify fields
type DjProfile = {
  id: string;
  user_id: string;
  display_name: string;
  photo_url: string | null;
  website_url: string | null;
  slug: string;
  average_rating: number;
  // New Spotify fields
  spotify_user_id: string | null;
  spotify_access_token: string | null;
  spotify_refresh_token: string | null;
  spotify_token_expires_at: string | null;
};

// Session with Spotify playlist
type Session = {
  id: string;
  dj_id: string;
  name: string;
  photo_url: string | null;
  is_live: boolean;
  // New Spotify field
  spotify_playlist_id: string | null;
  created_at: string;
};

// Song request with Spotify track
type SongRequest = {
  id: string;
  guest_name: string;
  song_title: string;
  song_artist: string;
  status: string;
  created_at: string;
  upvotes: number;
  downvotes: number;
  priority_score: number;
  // New Spotify field
  track_uri: string | null;
};
```

## 🚀 Implementation Steps

### 1. Run the Migration

1. Go to your **Supabase Dashboard**
2. Navigate to **SQL Editor**
3. Copy and paste the contents of `0003_add_spotify_integration.sql`
4. Click **Run** to execute the migration

### 2. Verify the Migration

After running, you should see:
```
Migration completed successfully!
spotify_dj_columns: 4
spotify_session_columns: 1  
spotify_request_columns: 1
```

### 3. Update Your Application

The TypeScript types have already been updated in:
- `src/app/dashboard/page.tsx` (DJ dashboard)
- `src/app/dj/[slug]/page.tsx` (Guest landing page)

## 🔧 Next Steps for Full Integration

### 1. **Spotify OAuth Setup**
- Register your app with Spotify Developer Dashboard
- Implement OAuth flow for DJ authentication
- Store tokens in the new database fields

### 2. **Playlist Management**
- Create Spotify playlists when sessions go live
- Store playlist IDs in `spotify_playlist_id` field
- Update playlists when songs are requested

### 3. **Track Addition**
- Use Spotify Web API to add tracks to playlists
- Store track URIs in `track_uri` field
- Handle track search and selection

### 4. **Token Management**
- Implement token refresh logic
- Handle expired tokens gracefully
- Secure token storage and transmission

## 📱 API Endpoints to Implement

### Spotify Integration Endpoints:

```typescript
// OAuth endpoints
POST /api/spotify/auth/authorize
POST /api/spotify/auth/callback
POST /api/spotify/auth/refresh

// Playlist management
POST /api/spotify/playlists/create
POST /api/spotify/playlists/add-track
DELETE /api/spotify/playlists/remove-track

// Track search
GET /api/spotify/search?q={query}&type=track
```

## 🛡️ Security Considerations

### 1. **Token Security**
- Store tokens encrypted at rest
- Use HTTPS for all API calls
- Implement proper token refresh logic

### 2. **Rate Limiting**
- Respect Spotify API rate limits
- Implement exponential backoff for failures
- Cache responses when appropriate

### 3. **User Privacy**
- Only request necessary Spotify permissions
- Clear tokens on user logout
- Respect user data deletion requests

## 🔍 Testing the Integration

### 1. **Database Verification**
```sql
-- Check if new columns exist
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'djs' 
AND column_name LIKE 'spotify%';

-- Check if indexes exist
SELECT indexname, tablename 
FROM pg_indexes 
WHERE indexname LIKE '%spotify%';
```

### 2. **TypeScript Compilation**
```bash
# Verify types compile correctly
npx tsc --noEmit

# Run linting
npx eslint src/app/dashboard/page.tsx src/app/dj/[slug]/page.tsx
```

## 📚 Additional Resources

- [Spotify Web API Documentation](https://developer.spotify.com/documentation/web-api/)
- [Spotify OAuth Guide](https://developer.spotify.com/documentation/general/guides/authorization-guide/)
- [Supabase RLS Documentation](https://supabase.com/docs/guides/auth/row-level-security)

## 🎯 Summary

The database schema has been successfully extended to support:
- ✅ **Spotify OAuth integration** for DJs
- ✅ **Playlist management** for sessions
- ✅ **Track tracking** for song requests
- ✅ **Secure token storage** with proper RLS policies
- ✅ **TypeScript type safety** across the application

The foundation is now in place for full Spotify integration. The next phase involves implementing the OAuth flow, playlist management, and track addition functionality.

