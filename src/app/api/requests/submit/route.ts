import { NextRequest, NextResponse } from 'next/server';
import { addTracksToPlaylist, isTokenExpired, refreshAccessToken } from '@/lib/spotify';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: NextRequest) {
  try {
    console.log('Song request submission started');
    
    const { guest_name, song_title, song_artist, track_uri, session_id } = await request.json();
    console.log('Request data:', { guest_name, song_title, song_artist, track_uri, session_id });
    
    if (!guest_name || !song_title || !session_id) {
      console.log('Missing required fields');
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
    
    // Check if session is live
    console.log('Checking session:', session_id);
    const { data: session, error: sessionError } = await supabase
      .from('sessions')
      .select('id, dj_id, is_live, spotify_playlist_id')
      .eq('id', session_id)
      .single();
    
    console.log('Session check result:', { session, sessionError });
    
    if (sessionError || !session) {
      console.log('Session not found or error:', sessionError);
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }
    
    if (!session.is_live) {
      console.log('Session is not live');
      return NextResponse.json(
        { error: 'Session is not live' },
        { status: 400 }
      );
    }
    
    // Check for duplicate requests in the same session
    console.log('Checking for duplicates with track_uri:', track_uri);
    const { data: existingRequest, error: duplicateError } = await supabase
      .from('requests')
      .select('id')
      .eq('session_id', session_id)
      .eq('track_uri', track_uri)
      .single();
    
    console.log('Duplicate check result:', { existingRequest, duplicateError });
    
    if (existingRequest) {
      console.log('Duplicate request found');
      return NextResponse.json(
        { error: 'This song has already been requested in this session' },
        { status: 409 }
      );
    }
    
    // Create the song request
    console.log('Creating song request...');
    const { data: newRequest, error: insertError } = await supabase
      .from('requests')
      .insert({
        session_id,
        guest_name,
        song_title,
        song_artist: song_artist || 'Unknown Artist',
        track_uri,
        status: 'pending'
      })
      .select('*')
      .single();
    
    console.log('Request creation result:', { newRequest, insertError });
    
    if (insertError) {
      console.error('Failed to insert request:', insertError);
      return NextResponse.json(
        { error: 'Failed to create song request' },
        { status: 500 }
      );
    }
    
    // If we have a track URI and playlist ID, add to Spotify playlist
    if (track_uri && session.spotify_playlist_id) {
      try {
        // Get the DJ's Spotify credentials
        const { data: dj, error: djError } = await supabase
          .from('djs')
          .select('spotify_access_token, spotify_refresh_token, spotify_token_expires_at')
          .eq('id', session.dj_id)
          .single();
        
        if (!djError && dj && dj.spotify_access_token) {
          let accessToken = dj.spotify_access_token;
          
          // Check if token is expired and refresh if needed
          if (dj.spotify_token_expires_at && isTokenExpired(new Date(dj.spotify_token_expires_at).getTime())) {
            if (dj.spotify_refresh_token) {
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
                // Continue without adding to playlist
              }
            }
          }
          
          // Add track to Spotify playlist
          try {
            await addTracksToPlaylist(session.spotify_playlist_id, [track_uri], accessToken);
            
            // Update request status to indicate it was added to playlist
            await supabase
              .from('requests')
              .update({ status: 'added_to_playlist' })
              .eq('id', newRequest.id);
              
          } catch (playlistError) {
            console.error('Failed to add track to Spotify playlist:', playlistError);
            // Request was created but not added to playlist
          }
        }
      } catch (spotifyError) {
        console.error('Spotify integration error:', spotifyError);
        // Request was created but Spotify integration failed
      }
    }
    
    return NextResponse.json({ 
      success: true, 
      request: newRequest,
      message: 'Song request submitted successfully'
    });
    
  } catch (error) {
    console.error('Song request submission error:', error);
    return NextResponse.json(
      { error: 'Failed to submit song request' },
      { status: 500 }
    );
  }
}
