import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: NextRequest) {
	try {
		const { playlistId, trackUri } = await request.json();

		if (!playlistId || !trackUri) {
			return NextResponse.json(
				{ error: 'Missing playlistId or trackUri' },
				{ status: 400 }
			);
		}

		// Get the DJ's Spotify credentials from the session
		const { data: sessionData } = await createClient(
			process.env.NEXT_PUBLIC_SUPABASE_URL!,
			process.env.SUPABASE_SERVICE_ROLE_KEY!,
			{ auth: { autoRefreshToken: false, persistSession: false } }
		)
			.from('sessions')
			.select('djs(spotify_access_token, spotify_refresh_token, spotify_token_expires_at)')
			.eq('spotify_playlist_id', playlistId)
			.single();

		if (!sessionData?.djs) {
			return NextResponse.json(
				{ error: 'Session or DJ not found' },
				{ status: 404 }
			);
		}

		const { spotify_access_token, spotify_refresh_token, spotify_token_expires_at } = sessionData.djs;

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
				.eq('id', sessionData.djs.id);
		}

		// Remove the track from the Spotify playlist
		const removeResponse = await fetch(
			`https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
			{
				method: 'DELETE',
				headers: {
					'Authorization': `Bearer ${accessToken}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					tracks: [{ uri: trackUri }]
				})
			}
		);

		if (!removeResponse.ok) {
			const errorData = await removeResponse.json();
			return NextResponse.json(
				{ error: `Failed to remove track from Spotify: ${errorData.error?.message || 'Unknown error'}` },
				{ status: removeResponse.status }
			);
		}

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error('Error removing track from Spotify playlist:', error);
		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}
