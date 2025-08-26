import { NextRequest, NextResponse } from 'next/server';
import { createPlaylist, isTokenExpired, refreshAccessToken } from '@/lib/spotify';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: NextRequest) {
  try {
    const { sessionId, sessionName, djId } = await request.json();
    
    if (!sessionId || !sessionName || !djId) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }
    
    // Create a Supabase client with service role key to bypass RLS
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );
    
    // Get the DJ's Spotify credentials
    const { data: dj, error: djError } = await supabase
      .from('djs')
      .select('spotify_access_token, spotify_refresh_token, spotify_token_expires_at, spotify_user_id')
      .eq('id', djId)
      .single();
    
    if (djError || !dj) {
      return NextResponse.json(
        { error: 'DJ not found' },
        { status: 404 }
      );
    }
    
    if (!dj.spotify_access_token || !dj.spotify_user_id) {
      return NextResponse.json(
        { error: 'DJ has not connected Spotify' },
        { status: 400 }
      );
    }
    
    let accessToken = dj.spotify_access_token;
    
    // Check if token is expired and refresh if needed
    if (dj.spotify_token_expires_at && isTokenExpired(new Date(dj.spotify_token_expires_at).getTime())) {
      if (!dj.spotify_refresh_token) {
        return NextResponse.json(
          { error: 'Spotify token expired and no refresh token available' },
          { status: 400 }
        );
      }
      
      try {
        const newTokens = await refreshAccessToken(dj.spotify_refresh_token);
        accessToken = newTokens.access_token!;
        
        // Update the DJ's access token
        await supabase
          .from('djs')
          .update({
            spotify_access_token: accessToken,
            spotify_token_expires_at: new Date(newTokens.expires_at!).toISOString()
          })
          .eq('id', djId);
      } catch (refreshError) {
        console.error('Failed to refresh Spotify token:', refreshError);
        return NextResponse.json(
          { error: 'Failed to refresh Spotify token' },
          { status: 500 }
        );
      }
    }
    
    // Create the Spotify playlist
    const playlist = await createPlaylist(
      sessionName,
      'DJ Your Way Requests',
      accessToken,
      dj.spotify_user_id
    );
    
    return NextResponse.json({ 
      success: true, 
      playlistId: playlist.id,
      playlistUrl: playlist.external_urls.spotify
    });
    
  } catch (error) {
    console.error('Playlist creation error:', error);
    return NextResponse.json(
      { error: 'Failed to create Spotify playlist' },
      { status: 500 }
    );
  }
}

