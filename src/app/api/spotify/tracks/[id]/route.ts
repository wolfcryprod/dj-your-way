import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function GET(
	request: NextRequest,
	{ params }: { params: { id: string } }
) {
	try {
		const trackId = params.id;

		if (!trackId) {
			return NextResponse.json(
				{ error: 'Missing track ID' },
				{ status: 400 }
			);
		}

		// Get the DJ's Spotify credentials from the session
		// We need to find a session that has this track in its requests
		const { data: sessionData } = await createClient(
			process.env.NEXT_PUBLIC_SUPABASE_URL!,
			process.env.SUPABASE_SERVICE_ROLE_KEY!,
			{ auth: { autoRefreshToken: false, persistSession: false } }
		)
			.from('requests')
			.select(`
				sessions(
					djs(
						spotify_access_token,
						spotify_refresh_token,
						spotify_token_expires_at
					)
				)
			`)
			.eq('track_uri', `spotify:track:${trackId}`)
			.limit(1)
			.single();

		if (!sessionData?.sessions?.djs) {
			return NextResponse.json(
				{ error: 'Track not found in any session or DJ not connected to Spotify' },
				{ status: 404 }
			);
		}

		const { spotify_access_token, spotify_refresh_token, spotify_token_expires_at } = sessionData.sessions.djs;

		if (!spotify_access_token) {
			return NextResponse.json(
				{ error: 'DJ not connected to Spotify' },
				{ status: 400 }
			);
		}

		// Check if token is expired and refresh if needed
		let accessToken = spotify_access_token;
		if (spotify_token_expires_at && new Date(spotify_token_expires_at) <= new Date()) {
			if (!spotify_refresh_token) {
				return NextResponse.json(
					{ error: 'Spotify token expired and no refresh token available' },
					{ status: 400 }
				);
			}

			// Refresh the token
			const refreshResponse = await fetch('https://accounts.spotify.com/api/token', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/x-www-form-urlencoded',
					'Authorization': `Basic ${Buffer.from(
						`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
					).toString('base64')}`
				},
				body: new URLSearchParams({
					grant_type: 'refresh_token',
					refresh_token: spotify_refresh_token
				})
			});

			if (!refreshResponse.ok) {
				return NextResponse.json(
					{ error: 'Failed to refresh Spotify token' },
					{ status: 400 }
				);
			}

			const refreshData = await refreshResponse.json();
			accessToken = refreshData.access_token;

			// Update the DJ's token in the database
			await createClient(
				process.env.NEXT_PUBLIC_SUPABASE_URL!,
				process.env.SUPABASE_SERVICE_ROLE_KEY!,
				{ auth: { autoRefreshToken: false, persistSession: false } }
			)
				.from('djs')
				.update({
					spotify_access_token: accessToken,
					spotify_token_expires_at: new Date(Date.now() + refreshData.expires_in * 1000).toISOString()
				})
				.eq('id', sessionData.sessions.djs.id);
		}

		// Fetch track details from Spotify
		const trackResponse = await fetch(
			`https://api.spotify.com/v1/tracks/${trackId}`,
			{
				headers: {
					'Authorization': `Bearer ${accessToken}`
				}
			}
		);

		if (!trackResponse.ok) {
			const errorData = await trackResponse.json();
			return NextResponse.json(
				{ error: `Failed to fetch track from Spotify: ${errorData.error?.message || 'Unknown error'}` },
				{ status: trackResponse.status }
			);
		}

		const trackData = await trackResponse.json();
		return NextResponse.json(trackData);
	} catch (error) {
		console.error('Error fetching track from Spotify:', error);
		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}
