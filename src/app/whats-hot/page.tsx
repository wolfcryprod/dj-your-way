"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useRouter } from "next/navigation";

type HotSong = {
	id: string;
	song_title: string;
	song_artist: string;
	track_uri: string | null;
	request_count: number;
	total_upvotes: number;
	total_downvotes: number;
	net_score: number;
	album_cover_url?: string;
	first_requested: string;
	last_requested: string;
};

export default function WhatsHotPage() {
	const router = useRouter();
	const [loading, setLoading] = useState(true);
	const [hotSongs, setHotSongs] = useState<HotSong[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [user, setUser] = useState<any>(null);

	useEffect(() => {
		checkAuthAndLoadData();
	}, []);

	const checkAuthAndLoadData = async () => {
		try {
			// Check if user is authenticated
			const { data: authData } = await supabase.auth.getUser();
			if (!authData.user) {
				router.replace("/login");
				return;
			}

			setUser(authData.user);
			// Load songs directly with the user data
			await loadHotSongs(authData.user);
		} catch (error) {
			console.error("Auth error:", error);
			router.replace("/login");
		}
	};

	const loadHotSongs = async (currentUser?: any) => {
		try {
			setLoading(true);
			setError(null); // Clear any previous errors

			// Use the passed user or the state user
			const userToUse = currentUser || user;
			console.log('Loading hot songs for user:', userToUse);
			
			if (!userToUse) {
				setError("User not authenticated");
				setLoading(false);
				return;
			}

			// Get the DJ's ID
			const { data: djData, error: djError } = await supabase
				.from("djs")
				.select("id")
				.eq("user_id", userToUse.id)
				.single();

			if (djError) {
				console.error('DJ lookup error:', djError);
				setError(`DJ profile lookup failed: ${djError.message}`);
				setLoading(false);
				return;
			}
			
			if (!djData) {
				setError("DJ profile not found - please create your profile first");
				setLoading(false);
				return;
			}
			
			console.log('Found DJ profile:', djData);

			// First get all sessions for this DJ
			const { data: sessionsData, error: sessionsError } = await supabase
				.from("sessions")
				.select("id")
				.eq("dj_id", djData.id);

			if (sessionsError) {
				console.error('Sessions lookup error:', sessionsError);
				setError(`Failed to load sessions: ${sessionsError.message}`);
				setLoading(false);
				return;
			}

			if (!sessionsData || sessionsData.length === 0) {
				console.log('No sessions found for DJ');
				setHotSongs([]);
				setLoading(false);
				return;
			}

			const sessionIds = sessionsData.map(s => s.id);
			console.log('Found sessions:', sessionIds);

			// Get all song requests for these sessions
			const { data: requestsData, error: requestsError } = await supabase
				.from("requests")
				.select(`
					song_title,
					song_artist,
					track_uri,
					created_at,
					upvotes,
					downvotes,
					priority_score
				`)
				.in("session_id", sessionIds);

			if (requestsError) {
				console.error('Requests lookup error:', requestsError);
				setError(`Failed to load requests: ${requestsError.message}`);
				setLoading(false);
				return;
			}
			
			console.log('Found requests:', requestsData?.length || 0);

			// Handle case where there are no requests yet
			if (!requestsData || requestsData.length === 0) {
				setHotSongs([]);
				setLoading(false);
				return;
			}

			// Group and aggregate the data
			const songMap = new Map<string, HotSong>();

			requestsData.forEach((request) => {
				const key = `${request.song_title.toLowerCase()}_${request.song_artist.toLowerCase()}`;
				
				if (songMap.has(key)) {
					const existing = songMap.get(key)!;
					existing.request_count += 1;
					existing.total_upvotes += request.upvotes || 0;
					existing.total_downvotes += request.downvotes || 0;
					existing.net_score += request.priority_score || 0;
					
					// Update last requested date
					const requestDate = new Date(request.created_at);
					if (requestDate > new Date(existing.last_requested)) {
						existing.last_requested = request.created_at;
					}
				} else {
					songMap.set(key, {
						id: key,
						song_title: request.song_title,
						song_artist: request.song_artist,
						track_uri: request.track_uri,
						request_count: 1,
						total_upvotes: request.upvotes || 0,
						total_downvotes: request.downvotes || 0,
						net_score: request.priority_score || 0,
						first_requested: request.created_at,
						last_requested: request.created_at,
					});
				}
			});

			// Convert to array and sort by popularity (request count, then net score)
			const sortedSongs = Array.from(songMap.values()).sort((a, b) => {
				// First sort by request count (descending)
				if (b.request_count !== a.request_count) {
					return b.request_count - a.request_count;
				}
				// Then by net score (descending)
				return b.net_score - a.net_score;
			});

			// Fetch album covers for tracks with Spotify URIs
			const songsWithCovers = await Promise.all(
				sortedSongs.map(async (song) => {
					if (song.track_uri) {
						try {
							// Extract track ID from URI
							const trackId = song.track_uri.split(':').pop();
							if (trackId) {
								// Get track details from Spotify to get album cover
								const response = await fetch(`/api/spotify/tracks/${trackId}`);
								if (response.ok) {
									const trackData = await response.json();
									if (trackData.album?.images?.[0]?.url) {
										song.album_cover_url = trackData.album.images[0].url;
									}
								}
							}
						} catch (error) {
							console.error('Failed to fetch album cover for:', song.song_title, error);
						}
					}
					return song;
				})
			);

			setHotSongs(songsWithCovers);
		} catch (error) {
			console.error("Error loading hot songs:", error);
			setError("Failed to load hot songs");
		} finally {
			setLoading(false);
		}
	};

	const formatDate = (dateString: string) => {
		return new Date(dateString).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric'
		});
	};

	if (loading) {
		return (
			<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white flex items-center justify-center">
				<div className="text-center">
					<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4"></div>
					<p>Loading What's Hot...</p>
				</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white flex items-center justify-center">
				<div className="text-center">
					<p className="text-red-400 mb-4">{error}</p>
					<button
						onClick={() => router.push('/dashboard')}
						className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
					>
						Back to Dashboard
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white">
			<div className="max-w-6xl mx-auto p-6">
				{/* Header */}
				<div className="flex justify-between items-center mb-8">
					<div>
						<h1 className="text-4xl font-bold mb-2">🔥 What's Hot</h1>
						<p className="text-gray-300">Your most requested songs ranked by popularity</p>
					</div>
					<div className="flex space-x-3">
						<button
							onClick={() => router.push('/dashboard')}
							className="px-4 py-2 bg-white/10 backdrop-blur-sm rounded hover:bg-white/20 transition-colors"
						>
							← Dashboard
						</button>
						<button
							onClick={() => loadHotSongs()}
							className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors"
						>
							🔄 Refresh
						</button>
					</div>
				</div>

				{/* Stats Summary */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
					<div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
						<div>
							<div className="text-3xl font-bold text-yellow-400">{hotSongs.length}</div>
							<div className="text-gray-300">Unique Songs</div>
						</div>
						<div>
							<div className="text-3xl font-bold text-green-400">
								{hotSongs.reduce((sum, song) => sum + song.request_count, 0)}
							</div>
							<div className="text-gray-300">Total Requests</div>
						</div>
						<div>
							<div className="text-3xl font-bold text-blue-400">
								{hotSongs.reduce((sum, song) => sum + song.total_upvotes, 0)}
							</div>
							<div className="text-gray-300">Total Upvotes</div>
						</div>
						<div>
							<div className="text-3xl font-bold text-purple-400">
								{hotSongs.reduce((sum, song) => sum + song.total_downvotes, 0)}
							</div>
							<div className="text-gray-300">Total Downvotes</div>
						</div>
					</div>
				</div>

				{/* Hot Songs List */}
				{hotSongs.length > 0 ? (
					<div className="space-y-4">
						{hotSongs.map((song, index) => (
							<div key={song.id} className="bg-white/10 backdrop-blur-sm rounded-lg p-6 border border-white/20">
								<div className="flex items-center space-x-6">
									{/* Rank */}
									<div className="flex-shrink-0">
										<div className={`w-16 h-16 rounded-full flex items-center justify-center text-2xl font-bold ${
											index === 0 ? 'bg-yellow-500 text-black' :
											index === 1 ? 'bg-gray-400 text-black' :
											index === 2 ? 'bg-amber-600 text-white' :
											'bg-white/20 text-white'
										}`}>
											#{index + 1}
										</div>
									</div>

									{/* Album Cover */}
									<div className="flex-shrink-0">
										{song.album_cover_url ? (
											<img
												src={song.album_cover_url}
												alt={`${song.song_title} album cover`}
												className="w-20 h-20 rounded-lg object-cover shadow-lg"
											/>
										) : (
											<div className="w-20 h-20 rounded-lg bg-white/10 flex items-center justify-center">
												<span className="text-4xl">🎵</span>
											</div>
										)}
									</div>

									{/* Song Info */}
									<div className="flex-1">
										<h3 className="text-2xl font-bold mb-2">{song.song_title}</h3>
										<p className="text-xl text-gray-300 mb-3">by {song.song_artist}</p>
										
										{/* Stats */}
										<div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
											<div className="text-center">
												<div className="text-2xl font-bold text-yellow-400">{song.request_count}</div>
												<div className="text-gray-400">Requests</div>
											</div>
											<div className="text-center">
												<div className="text-2xl font-bold text-green-400">{song.total_upvotes}</div>
												<div className="text-gray-400">Upvotes</div>
											</div>
											<div className="text-center">
												<div className="text-2xl font-bold text-red-400">{song.total_downvotes}</div>
												<div className="text-gray-400">Downvotes</div>
											</div>
											<div className="text-center">
												<div className={`text-2xl font-bold ${
													song.net_score > 0 ? 'text-green-400' :
													song.net_score < 0 ? 'text-red-400' : 'text-gray-400'
												}`}>
													{song.net_score > 0 ? '+' : ''}{song.net_score}
												</div>
												<div className="text-gray-400">Net Score</div>
											</div>
										</div>
									</div>

									{/* Dates */}
									<div className="flex-shrink-0 text-right text-sm text-gray-400">
										<div className="mb-2">
											<div className="font-medium">First Requested</div>
											<div>{formatDate(song.first_requested)}</div>
										</div>
										<div>
											<div className="font-medium">Last Requested</div>
											<div>{formatDate(song.last_requested)}</div>
										</div>
									</div>
								</div>
							</div>
						))}
					</div>
				) : (
					<div className="text-center py-12">
						<div className="text-6xl mb-4">🎵</div>
						<h3 className="text-2xl font-semibold mb-2">No songs requested yet</h3>
						<p className="text-gray-300 mb-6">Start a live session and let guests request songs to see what's hot!</p>
						<button
							onClick={() => router.push('/dashboard')}
							className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
						>
							Go to Dashboard
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
