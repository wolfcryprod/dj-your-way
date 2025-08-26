import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: NextRequest) {
	try {
		const { sessionId } = await request.json();

		if (!sessionId) {
			return NextResponse.json(
				{ error: 'Missing sessionId' },
				{ status: 400 }
			);
		}

		// Get the session and DJ's Spotify credentials
		const { data: sessionData } = await createClient(
			process.env.NEXT_PUBLIC_SUPABASE_URL!,
			process.env.SUPABASE_SERVICE_ROLE_KEY!,
			{ auth: { autoRefreshToken: false, persistSession: false } }
		)
			.from('sessions')
			.select(`
				spotify_playlist_id,
				djs(
					id,
					spotify_access_token,
					spotify_refresh_token,
					spotify_token_expires_at
				)
			`)
			.eq('id', sessionId)
			.single();

		if (!sessionData?.djs || !sessionData.spotify_playlist_id) {
			return NextResponse.json(
				{ error: 'Session or playlist not found' },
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

		// Get all requests for this session, ordered by priority score
		const { data: requests } = await createClient(
			process.env.NEXT_PUBLIC_SUPABASE_URL!,
			process.env.SUPABASE_SERVICE_ROLE_KEY!,
			{ auth: { autoRefreshToken: false, persistSession: false } }
		)
			.from('requests')
			.select('track_uri')
			.eq('session_id', sessionId)
			.not('track_uri', 'is', null)
			.order('priority_score', { ascending: false })
			.order('created_at', { ascending: true });

		if (!requests || requests.length === 0) {
			return NextResponse.json({ success: true, message: 'No tracks to reorder' });
		}

		// Get current playlist tracks
		const playlistResponse = await fetch(
			`https://api.spotify.com/v1/playlists/${sessionData.spotify_playlist_id}/tracks`,
			{
				headers: {
					'Authorization': `Bearer ${accessToken}`
				}
			}
		);

		if (!playlistResponse.ok) {
			return NextResponse.json(
				{ error: 'Failed to fetch current playlist' },
				{ status: playlistResponse.status }
			);
		}

		const playlistData = await playlistResponse.json();
		const currentTracks = playlistData.items.map((item: any) => item.track.uri);

		// Create new track order based on priority scores
		const newTrackOrder = requests.map(req => req.track_uri).filter(Boolean);

		// Check if the order needs to change
		if (JSON.stringify(currentTracks) === JSON.stringify(newTrackOrder)) {
			return NextResponse.json({ success: true, message: 'Playlist already in correct order' });
		}

		// Clear the playlist and add tracks in the new order
		// First, remove all tracks
		if (currentTracks.length > 0) {
			const clearResponse = await fetch(
				`https://api.spotify.com/v1/playlists/${sessionData.spotify_playlist_id}/tracks`,
				{
					method: 'DELETE',
					headers: {
						'Authorization': `Bearer ${accessToken}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						tracks: currentTracks.map(uri => ({ uri }))
					})
				}
			);

			if (!clearResponse.ok) {
				return NextResponse.json(
					{ error: 'Failed to clear playlist' },
					{ status: clearResponse.status }
				);
			}
		}

		// Add tracks back in the new order
		if (newTrackOrder.length > 0) {
			const addResponse = await fetch(
				`https://api.spotify.com/v1/playlists/${sessionData.spotify_playlist_id}/tracks`,
				{
					method: 'POST',
					headers: {
						'Authorization': `Bearer ${accessToken}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						uris: newTrackOrder
					})
				}
			);

			if (!addResponse.ok) {
				return NextResponse.json(
					{ error: 'Failed to add tracks to playlist' },
					{ status: addResponse.status }
				);
			}
		}

		return NextResponse.json({ 
			success: true, 
			message: `Playlist reordered with ${newTrackOrder.length} tracks` 
		});
	} catch (error) {
		console.error('Error reordering Spotify playlist:', error);
		return NextResponse.json(
			{ error: 'Internal server error' },
			{ status: 500 }
		);
	}
}
