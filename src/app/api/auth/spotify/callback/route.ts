import { NextRequest, NextResponse } from 'next/server';
import { exchangeCodeForTokens, getSpotifyUser } from '@/lib/spotify';
import { createClient } from '@supabase/supabase-js';

export async function GET(request: NextRequest) {
  // Get the base URL for redirects at the top level
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  
  try {
    console.log('Spotify callback received:', request.url);
    
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    
    console.log('Callback params:', { code: !!code, state, error });
    console.log('Using base URL:', baseUrl);
    
    // Check for OAuth errors
    if (error) {
      console.log('OAuth error:', error);
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=${encodeURIComponent(error)}`
      );
    }
    
    // Verify required parameters
    if (!code || !state) {
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=missing_parameters`
      );
    }
    
    // Check if service role key is available
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      console.error('SUPABASE_SERVICE_ROLE_KEY is not set');
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=server_configuration_error`
      );
    }
    
    // Extract user ID from state (format: userId_randomString)
    const userId = state.split('_')[0];
    console.log('Extracted user ID from state:', userId);
    
    if (!userId) {
      console.log('No user ID in state - redirecting to error');
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=invalid_state_format`
      );
    }
    
    // Create a Supabase client with service role key to bypass RLS for verification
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
    
    // Verify state parameter from database
    const { data: stateData, error: stateError } = await supabase
      .from('spotify_auth_states')
      .select('*')
      .eq('state', state)
      .single();
    
    console.log('State verification:', { 
      hasStateData: !!stateData, 
      stateError: stateError?.message,
      stateExpires: stateData?.expires_at 
    });
    
    if (stateError || !stateData) {
      console.log('State not found in database - redirecting to error');
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=invalid_state`
      );
    }
    
    // Check if state has expired
    if (new Date(stateData.expires_at) < new Date()) {
      console.log('State has expired - redirecting to error');
      // Clean up expired state
      await supabase.from('spotify_auth_states').delete().eq('state', state);
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=state_expired`
      );
    }
    
    console.log('Verified user ID from state:', stateData.user_id);
    
    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code);
    console.log('Successfully exchanged code for tokens');
    
    // Get Spotify user profile
    const spotifyUser = await getSpotifyUser(tokens.access_token);
    console.log('Retrieved Spotify user profile:', spotifyUser.display_name);
    
    // Update DJ profile with Spotify credentials
    const { error: updateError } = await supabase
      .from('djs')
      .update({
        spotify_user_id: spotifyUser.id,
        spotify_access_token: tokens.access_token,
        spotify_refresh_token: tokens.refresh_token,
        spotify_token_expires_at: new Date(tokens.expires_at).toISOString()
      })
      .eq('user_id', stateData.user_id);
    
    if (updateError) {
      console.error('Failed to update DJ profile:', updateError);
      // Clean up the state
      await supabase.from('spotify_auth_states').delete().eq('state', state);
      return NextResponse.redirect(
        `${baseUrl}/dashboard?error=spotify_auth_failed&message=profile_update_failed`
      );
    }
    
    console.log('Successfully updated DJ profile with Spotify credentials');
    
    // Clean up the temporary state
    await supabase.from('spotify_auth_states').delete().eq('state', state);
    console.log('Cleaned up temporary state');
    
    // Redirect to success
    return NextResponse.redirect(
      `${baseUrl}/dashboard?success=spotify_connected&spotify_user=${encodeURIComponent(spotifyUser.display_name)}`
    );
    
  } catch (error) {
    console.error('Spotify callback error:', error);
    return NextResponse.redirect(
      `${baseUrl}/dashboard?error=spotify_auth_failed&message=callback_error`
    );
  }
}
