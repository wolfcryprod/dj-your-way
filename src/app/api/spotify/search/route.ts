import { NextRequest, NextResponse } from 'next/server';
import { searchTracks, isTokenExpired, refreshAccessToken } from '@/lib/spotify';
import { createClient } from '@supabase/supabase-js';

export async function GET(request: NextRequest) {
  try {
    console.log('Spotify search API called');
    
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q');
    const sessionId = searchParams.get('session_id');
    
    console.log('Search params:', { query, sessionId });
    
    if (!query || !sessionId) {
      console.log('Missing required parameters');
      return NextResponse.json(
        { error: 'Missing query or session_id parameter' },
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
    
    // Get the session to find the DJ
    console.log('Looking up session:', sessionId);
    const { data: session, error: sessionError } = await supabase
      .from('sessions')
      .select('dj_id')
      .eq('id', sessionId)
      .eq('is_live', true)
      .single();
    
    console.log('Session lookup result:', { session, sessionError });
    
    if (sessionError || !session) {
      console.log('Session not found or error:', sessionError);
      return NextResponse.json(
        { error: 'Session not found or not live' },
        { status: 404 }
      );
    }
    
    // Get the DJ's Spotify credentials
    console.log('Looking up DJ with ID:', session.dj_id);
    const { data: dj, error: djError } = await supabase
      .from('djs')
      .select('spotify_access_token, spotify_refresh_token, spotify_token_expires_at, display_name')
      .eq('id', session.dj_id)
      .single();
    
    console.log('DJ lookup result:', { dj, djError });
    
    if (djError || !dj) {
      console.log('DJ not found or error:', djError);
      return NextResponse.json(
        { error: 'DJ not found' },
        { status: 404 }
      );
    }
    
    if (!dj.spotify_access_token) {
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
          .eq('id', session.dj_id);
      } catch (refreshError) {
        console.error('Failed to refresh Spotify token:', refreshError);
        return NextResponse.json(
          { error: 'Failed to refresh Spotify token' },
          { status: 500 }
        );
      }
    }
    
    // Search for tracks
    const tracks = await searchTracks(query, accessToken);
    
    return NextResponse.json({ tracks });
    
  } catch (error) {
    console.error('Spotify search error:', error);
    return NextResponse.json(
      { error: 'Failed to search Spotify tracks' },
      { status: 500 }
    );
  }
}
