import { NextRequest, NextResponse } from 'next/server';
import { getSpotifyAuthUrl } from '@/lib/spotify';
import { createClient } from '@supabase/supabase-js';

export async function GET(request: NextRequest) {
  try {
    console.log('Spotify auth route called');
    console.log('Environment check:', {
      hasClientId: !!process.env.SPOTIFY_CLIENT_ID,
      hasClientSecret: !!process.env.SPOTIFY_CLIENT_SECRET,
      hasRedirectUri: !!process.env.SPOTIFY_REDIRECT_URI,
      hasAppUrl: !!process.env.NEXT_PUBLIC_APP_URL
    });
    
    // Try to get user from Authorization header first
    const authHeader = request.headers.get('authorization');
    let user = null;
    let authError = null;
    
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      console.log('Trying to get user from Bearer token');
      
      // Create a new Supabase client with the user's access token
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          global: {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        }
      );
      
      const { data: { user: tokenUser }, error: tokenErr } = await supabase.auth.getUser();
      if (!tokenErr && tokenUser) {
        user = tokenUser;
        console.log('User found from Bearer token:', user.id);
      } else {
        console.log('Bearer token auth failed:', tokenErr?.message);
      }
    }
    
    // If no user from token, try to get from session
    if (!user) {
      console.log('Trying to get user from session');
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );
      
      const { data: { user: sessionUser }, error: sessionErr } = await supabase.auth.getUser();
      if (!sessionErr && sessionUser) {
        user = sessionUser;
        console.log('User found from session:', user.id);
      } else {
        authError = sessionErr;
        console.log('Session auth failed:', sessionErr?.message);
      }
    }
    
    console.log('Auth check:', { hasUser: !!user, authError: authError?.message });
    
    if (!user) {
      console.log('Authentication failed, returning 401');
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }
    
    // Generate a state parameter that includes the user ID
    const state = `${user.id}_${Math.random().toString(36).substring(7)}`;
    console.log('Generated state:', state);
    
    // Create a Supabase client with the user's context for the insert
    const supabaseWithAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: {
          headers: {
            Authorization: `Bearer ${authHeader ? authHeader.substring(7) : ''}`
          }
        }
      }
    );
    
    // Store the state in the database for verification on callback
    const { error: stateError } = await supabaseWithAuth
      .from('spotify_auth_states')
      .insert({
        state: state,
        user_id: user.id,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() // 10 minutes
      });
    
    if (stateError) {
      console.error('Failed to store state in database:', stateError);
      return NextResponse.json(
        { error: 'Failed to store authentication state' },
        { status: 500 }
      );
    }
    
    console.log('State stored in database successfully');
    
    // Get the Spotify authorization URL
    const authUrl = getSpotifyAuthUrl(state);
    console.log('Generated auth URL:', authUrl);
    
    return NextResponse.json({ authUrl });
  } catch (error) {
    console.error('Spotify auth error:', error);
    return NextResponse.json(
      { error: 'Failed to initiate Spotify authentication' },
      { status: 500 }
    );
  }
}
