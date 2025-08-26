"use client";

import { useEffect, useState, useCallback } from "react";
import { use } from "react";
import { supabase } from "@/lib/supabaseClient";

type DjProfile = {
	id: string;
	display_name: string;
	photo_url: string | null;
	website_url: string | null;
	slug: string;
	average_rating: number;
	spotify_user_id: string | null;
	spotify_access_token: string | null;
	spotify_refresh_token: string | null;
	spotify_token_expires_at: string | null;
};

type LiveSession = {
	id: string;
	dj_id: string;
	name: string;
	photo_url: string | null;
	spotify_playlist_id: string | null;
};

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
	track_uri: string | null;
};

export default function DjLandingPage({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = use(params);
	const [profile, setProfile] = useState<DjProfile | null>(null);
	const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
	const [requests, setRequests] = useState<SongRequest[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [newRequest, setNewRequest] = useState({
		guest_name: "",
		song_title: "",
		song_artist: "",
		track_uri: "",
	});
	const [searchQuery, setSearchQuery] = useState("");
	const [searchResults, setSearchResults] = useState<any[]>([]);
	const [searching, setSearching] = useState(false);
	const [selectedTrack, setSelectedTrack] = useState<any>(null);
	const [submitting, setSubmitting] = useState(false);
	const [showRatingForm, setShowRatingForm] = useState(false);
	const [ratingForm, setRatingForm] = useState({
		rating: 5,
		comment: "",
	});
	const [voting, setVoting] = useState<{id: string, type: 'up' | 'down'} | null>(null);
	const [voteMessage, setVoteMessage] = useState<string | null>(null);
	const [hasOptimisticUpdates, setHasOptimisticUpdates] = useState(false);
	const [guestVotes, setGuestVotes] = useState<Record<string, 'up' | 'down'>>({});

	// Generate or retrieve guest ID from localStorage
	const getGuestId = useCallback(() => {
		let guestId = localStorage.getItem('dj-guest-id');
		if (!guestId) {
			guestId = 'guest-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
			localStorage.setItem('dj-guest-id', guestId);
		}
		return guestId;
	}, []);



	const loadDjData = useCallback(async () => {
		try {
			// Load DJ profile
			const { data: profileData, error: profileErr } = await supabase
				.from("djs")
				.select("*")
				.eq("slug", slug)
				.single();

			if (profileErr) {
				setError("DJ not found");
				setLoading(false);
				return;
			}

			setProfile(profileData);

			// Load live session
			const { data: sessionData } = await supabase
				.from("sessions")
				.select("*")
				.eq("dj_id", profileData.id)
				.eq("is_live", true)
				.single();

			if (sessionData) {
				setLiveSession(sessionData);
				// Load requests for live session, ordered by priority score
				const { data: requestsData, error: requestsError } = await supabase
					.from("requests")
					.select("*")
					.eq("session_id", sessionData.id)
					.order("priority_score", { ascending: false })
					.order("created_at", { ascending: true });
				
				if (requestsError) {
					console.error("Error loading requests:", requestsError);
				}
				
				if (requestsData) {
					console.log("Loaded requests from database:", requestsData); // Debug log
					
					// If we have optimistic updates, merge them with database data instead of overwriting
					if (hasOptimisticUpdates) {
						console.log("Preserving optimistic updates while syncing with database");
						setRequests(prevRequests => {
							// Create a map of current optimistic requests
							const optimisticMap = new Map(prevRequests.map(req => [req.id, req]));
							
							// Merge database data with optimistic updates
							const mergedRequests = requestsData.map(dbRequest => {
								const optimisticRequest = optimisticMap.get(dbRequest.id);
								if (optimisticRequest) {
									// Use optimistic data for this request
									return optimisticRequest;
								}
								// Use database data for requests without optimistic updates
								return dbRequest;
							});
							
							// Sort by priority score (highest first), then by creation time
							return mergedRequests.sort((a, b) => {
								if (b.priority_score !== a.priority_score) {
									return b.priority_score - a.priority_score;
								}
								return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
							});
						});
					} else {
						// No optimistic updates, use database data directly
						setRequests(requestsData);
					}
					
					// Clear optimistic updates flag since we're now synced with database
					setHasOptimisticUpdates(false);
				}

				// Load existing votes for this guest
				const guestId = getGuestId();
				const { data: votesData } = await supabase
					.from("request_votes")
					.select("request_id, vote_type")
					.eq("guest_ip", guestId);

				if (votesData) {
					const votesMap: Record<string, 'up' | 'down'> = {};
					votesData.forEach(vote => {
						votesMap[vote.request_id] = vote.vote_type;
					});
					setGuestVotes(votesMap);
				}
			}

			setLoading(false);
		} catch {
			setError("Failed to load DJ data");
			setLoading(false);
		}
	}, [slug, getGuestId, hasOptimisticUpdates]);

	useEffect(() => {
		loadDjData();
	}, [loadDjData]);

	const handleSpotifySearch = async () => {
		if (!searchQuery.trim() || !liveSession) return;
		
		setSearching(true);
		try {
			const response = await fetch(`/api/spotify/search?q=${encodeURIComponent(searchQuery)}&session_id=${liveSession.id}`);
			const data = await response.json();
			
			if (response.ok) {
				setSearchResults(data.tracks || []);
			} else {
				setError(data.error || 'Failed to search Spotify');
			}
		} catch (error) {
			console.error('Spotify search error:', error);
			setError('Failed to search Spotify');
		} finally {
			setSearching(false);
		}
	};

	const handleTrackSelect = (track: any) => {
		setSelectedTrack(track);
		setNewRequest(prev => ({
			...prev,
			song_title: track.name,
			song_artist: track.artists.map((a: any) => a.name).join(', '),
			track_uri: track.uri
		}));
		setSearchResults([]);
		setSearchQuery("");
	};

	const handleSubmitRequest = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (!liveSession || !newRequest.guest_name.trim() || !newRequest.song_title.trim()) return;

		setSubmitting(true);
		try {
			const response = await fetch('/api/requests/submit', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					...newRequest,
					session_id: liveSession.id
				}),
			});

			const data = await response.json();
			
			if (response.ok) {
				setRequests(prev => [data.request, ...prev]);
				setNewRequest({ guest_name: "", song_title: "", song_artist: "", track_uri: "" });
				setSelectedTrack(null);
				setError(null);
			} else {
				setError(data.error || 'Failed to submit request');
			}
		} catch (error) {
			console.error('Request submission error:', error);
			setError('Failed to submit request');
		} finally {
			setSubmitting(false);
		}
	};

	const handleSubmitRating = async () => {
		if (!profile) return;
		
		setSubmitting(true);
		const { error: ratingErr } = await supabase
			.from("reviews")
			.insert({
				dj_id: profile.id,
				rating: ratingForm.rating,
				comment: ratingForm.comment || null,
			});

		if (ratingErr) {
			setError(ratingErr.message);
		} else {
			// Refresh DJ data to get updated rating
			await loadDjData();
			setShowRatingForm(false);
			setRatingForm({ rating: 5, comment: "" });
		}
		setSubmitting(false);
	};

	const handleVote = async (requestId: string, voteType: 'up' | 'down') => {
		if (voting) return; // Prevent multiple simultaneous votes
		
		// Check if guest already voted on this request
		const existingVote = guestVotes[requestId];
		if (existingVote === voteType) {
			setVoteMessage("You've already voted this way on this song!");
			setTimeout(() => setVoteMessage(null), 3000);
			return;
		}
		
		console.log(`=== VOTING DEBUG START ===`);
		console.log(`Voting ${voteType} on request ${requestId}`);
		console.log(`Existing vote: ${existingVote}`);
		console.log(`Current request state:`, requests.find(r => r.id === requestId));
		
		setVoting({ id: requestId, type: voteType });
		
		try {
			const guestId = getGuestId();
			console.log(`Guest ID: ${guestId}`);
			
			// Check current database state BEFORE voting
			console.log('Checking database state BEFORE vote...');
			const { data: beforeData, error: beforeError } = await supabase
				.from("requests")
				.select("id, upvotes, downvotes, priority_score")
				.eq("id", requestId)
				.single();
			
			console.log('Database state BEFORE vote:', { beforeData, beforeError });
			
			console.log('Submitting vote to database...');
			
			// Insert or update vote
			const { data, error: voteErr } = await supabase
				.from("request_votes")
				.upsert({
					request_id: requestId,
					guest_ip: guestId,
					vote_type: voteType,
				}, {
					onConflict: 'request_id,guest_ip'
				});

			if (voteErr) {
				console.error('Vote error:', voteErr);
				setError(voteErr.message);
				setVoteMessage(`Error: ${voteErr.message}`);
			} else {
				console.log('Vote submitted successfully:', data);
				
				// Check database state AFTER voting
				console.log('Checking database state AFTER vote...');
				const { data: afterData, error: afterError } = await supabase
					.from("requests")
					.select("id, upvotes, downvotes, priority_score")
					.eq("id", requestId)
					.single();
				
				console.log('Database state AFTER vote:', { afterData, afterError });
				
				// Check if the trigger actually updated the request
				if (afterData) {
					const upvotesChanged = afterData.upvotes !== beforeData?.upvotes;
					const downvotesChanged = afterData.downvotes !== beforeData?.downvotes;
					const priorityChanged = afterData.priority_score !== beforeData?.priority_score;
					
					console.log('Trigger update check:', {
						upvotesChanged,
						downvotesChanged,
						priorityChanged,
						before: beforeData,
						after: afterData
					});
				}
				
				setVoteMessage(`Vote submitted successfully!`);
				
				// Update guest votes state
				setGuestVotes(prev => ({
					...prev,
					[requestId]: voteType
				}));
				
				// Force immediate UI update with optimistic update
				setRequests(prev => {
					const updated = prev.map(req => {
						if (req.id === requestId) {
							let upvotesChange = 0;
							let downvotesChange = 0;
							let priorityChange = 0;
							
							// If changing vote, remove old vote first
							if (existingVote === 'up') {
								upvotesChange = -1;
								priorityChange = -1;
							} else if (existingVote === 'down') {
								downvotesChange = -1;
								priorityChange = 1;
							}
							
							// Add new vote
							if (voteType === 'up') {
								upvotesChange += 1;
								priorityChange += 1;
							} else {
								downvotesChange += 1;
								priorityChange -= 1;
							}
							
							const newRequest = {
								...req,
								upvotes: req.upvotes + upvotesChange,
								downvotes: req.downvotes + downvotesChange,
								priority_score: req.priority_score + priorityChange
							};
							
							console.log('Optimistic update:', {
								old: { upvotes: req.upvotes, downvotes: req.downvotes, priority: req.priority_score },
								new: { upvotes: newRequest.upvotes, downvotes: newRequest.downvotes, priority: newRequest.priority_score },
								changes: { upvotesChange, downvotesChange, priorityChange }
							});
							
							return newRequest;
						}
						return req;
					});
					
					// Sort by priority score (highest first), then by creation time
					return updated.sort((a, b) => {
						if (b.priority_score !== a.priority_score) {
							return b.priority_score - a.priority_score;
						}
						return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
					});
				});
				
				// Mark that we have optimistic updates
				setHasOptimisticUpdates(true);
				
				console.log('Vote submitted successfully - keeping optimistic update');
				
				// Schedule a delayed refresh to ensure database triggers complete
				setTimeout(async () => {
					console.log('=== DELAYED REFRESH DEBUG ===');
					console.log('Delayed refresh to sync with database...');
					
					// Check what the database actually has for this request
					const { data: checkData, error: checkError } = await supabase
						.from("requests")
						.select("id, upvotes, downvotes, priority_score")
						.eq("id", requestId)
						.single();
					
					console.log('Database check result:', { checkData, checkError });
					
					// Check the request_votes table
					const { data: votesData, error: votesError } = await supabase
						.from("request_votes")
						.select("request_id, vote_type, guest_ip")
						.eq("request_id", requestId);
					
					console.log('Votes table check:', { votesData, votesError });
					
					// Now refresh the full data, but preserve optimistic updates
					await loadDjData();
					console.log('=== DELAYED REFRESH COMPLETE ===');
					
					// Automatically reorder Spotify playlist based on new voting
					if (liveSession?.id) {
						try {
							console.log('Reordering Spotify playlist based on new voting...');
							await fetch('/api/spotify/playlists/reorder', {
								method: 'POST',
								headers: { 'Content-Type': 'application/json' },
								body: JSON.stringify({ sessionId: liveSession.id })
							});
							console.log('Spotify playlist reordered successfully');
						} catch (error) {
							console.error('Failed to reorder Spotify playlist:', error);
						}
					}
				}, 3000); // 3 second delay to ensure database triggers complete
			}
		} catch (err) {
			console.error('Vote exception:', err);
			setError("Failed to submit vote");
		} finally {
			setVoting(null);
			console.log('=== VOTING DEBUG END ===');
			// Clear message after 3 seconds
			setTimeout(() => setVoteMessage(null), 3000);
		}
	};

	if (loading) {
		return (
			<div className="min-h-screen flex items-center justify-center">
				<p>Loading...</p>
			</div>
		);
	}

	if (error || !profile) {
		return (
			<div className="min-h-screen flex items-center justify-center">
				<p className="text-red-600">{error || "DJ not found"}</p>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white">
			<div className="max-w-4xl mx-auto p-6">
				{/* DJ Profile Header */}
				<div className="text-center mb-12">
					{profile.photo_url && (
						<img
							src={profile.photo_url}
							alt={profile.display_name}
							className="w-32 h-32 rounded-full mx-auto mb-4 object-cover"
						/>
					)}
					<h1 className="text-4xl font-bold mb-2">{profile.display_name}</h1>
					<div className="flex items-center justify-center space-x-4 text-lg">
						<span>⭐ {profile.average_rating.toFixed(1)}</span>
						{profile.website_url && (
							<a
								href={profile.website_url}
								target="_blank"
								rel="noopener noreferrer"
								className="text-blue-300 hover:text-blue-200 underline"
							>
								Website
							</a>
						)}
					</div>
				</div>

				{/* What's Hot Section */}
				{requests.length > 0 && (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
						<h2 className="text-2xl font-semibold mb-4 text-center">🔥 What's Hot</h2>
						<p className="text-gray-300 text-center mb-4">Most requested songs by this DJ</p>
						
						{/* Top 3 Songs */}
						<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
							{requests.slice(0, 3).map((request, index) => (
								<div key={request.id} className="text-center p-4 bg-white/5 rounded-lg border border-white/20">
									<div className={`w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold mx-auto mb-3 ${
										index === 0 ? 'bg-yellow-500 text-black' :
										index === 1 ? 'bg-gray-400 text-black' :
										'bg-amber-600 text-white'
									}`}>
										#{index + 1}
									</div>
									<h3 className="font-semibold mb-1 text-sm">{request.song_title}</h3>
									<p className="text-gray-300 text-xs mb-2">by {request.song_artist}</p>
									<div className="flex items-center justify-center space-x-2 text-xs">
										<span className="text-green-400">👍 {request.upvotes}</span>
										<span className="text-red-400">👎 {request.downvotes}</span>
									</div>
								</div>
							))}
						</div>
						
						{requests.length > 3 && (
							<p className="text-center text-gray-400 text-sm mt-4">
								...and {requests.length - 3} more songs in the queue
							</p>
						)}
					</div>
				)}

				{/* Rate the DJ Section */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
					<h2 className="text-xl font-semibold mb-4 text-center">Rate the DJ</h2>
					{!showRatingForm ? (
						<div className="text-center">
							<p className="text-gray-300 mb-4">How was your experience with {profile.display_name}?</p>
							<button
								onClick={() => setShowRatingForm(true)}
								className="px-6 py-3 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors font-semibold"
							>
								Leave a Rating
							</button>
						</div>
					) : (
						<div className="space-y-4">
							<div>
								<label className="block text-sm font-medium mb-2 text-center">Rating</label>
								<div className="flex justify-center space-x-2">
									{[1, 2, 3, 4, 5].map((star) => (
										<button
											key={star}
											type="button"
											onClick={() => setRatingForm(prev => ({ ...prev, rating: star }))}
											className={`text-3xl ${
												star <= ratingForm.rating 
													? 'text-yellow-400' 
													: 'text-gray-400'
											} hover:text-yellow-300 transition-colors`}
										>
											★
										</button>
									))}
								</div>
								<p className="text-sm text-gray-300 mt-2 text-center">
									{ratingForm.rating} out of 5 stars
								</p>
							</div>
							<div>
								<label className="block text-sm font-medium mb-2 text-center">Comment (Optional)</label>
								<textarea
									value={ratingForm.comment}
									onChange={(e) => setRatingForm(prev => ({ ...prev, comment: e.target.value }))}
									className="w-full rounded border px-3 py-2 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
									rows={3}
									placeholder="Tell us about your experience with this DJ..."
								/>
							</div>
							<div className="flex justify-center space-x-3">
								<button
									onClick={handleSubmitRating}
									disabled={submitting}
									className="px-6 py-2 bg-yellow-600 text-white rounded hover:bg-yellow-700 disabled:opacity-50 transition-colors font-semibold"
								>
									{submitting ? "Submitting..." : "Submit Rating"}
								</button>
								<button
									onClick={() => setShowRatingForm(false)}
									className="px-6 py-2 bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors"
								>
									Cancel
								</button>
							</div>
						</div>
					)}
				</div>

				{/* Live Session Status */}
				{liveSession ? (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8 text-center">
						<div className="flex items-center justify-center space-x-3 mb-4">
							<div className="w-3 h-3 bg-green-400 rounded-full animate-pulse"></div>
							<h2 className="text-2xl font-semibold">🎵 LIVE NOW</h2>
						</div>
						<h3 className="text-xl mb-2">{liveSession.name}</h3>
						{liveSession.photo_url && (
							<img
								src={liveSession.photo_url}
								alt={liveSession.name}
								className="w-24 h-24 rounded mx-auto object-cover"
							/>
						)}
					</div>
				) : (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8 text-center">
						<h2 className="text-2xl font-semibold mb-2">🔴 Currently Offline</h2>
						<p className="text-gray-300">Check back later for live sessions!</p>
					</div>
				)}

				{/* Song Request Form */}
				{liveSession && (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
						<h3 className="text-xl font-semibold mb-4 text-center">🎵 Request a Song</h3>
						
						{/* Spotify Search */}
						<div className="mb-6">
							<div className="flex space-x-2 mb-4">
								<input
									type="text"
									placeholder="Search for a song..."
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="flex-1 rounded border border-white/30 px-3 py-2 text-white bg-white/10 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-white/50"
								/>
								<button
									type="button"
									onClick={handleSpotifySearch}
									disabled={searching || !searchQuery.trim()}
									className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50 transition-colors"
								>
									{searching ? "Searching..." : "🔍 Search"}
								</button>
							</div>
							
							{/* Search Results */}
							{searchResults.length > 0 && (
								<div className="space-y-2 max-h-60 overflow-y-auto">
									{searchResults.map((track) => (
										<div
											key={track.id}
											onClick={() => handleTrackSelect(track)}
											className="flex items-center space-x-3 p-3 bg-white/5 rounded cursor-pointer hover:bg-white/10 transition-colors border border-white/10"
										>
											{track.album.images[0] && (
												<img
													src={track.album.images[0].url}
													alt={track.album.name}
													className="w-12 h-12 rounded object-cover"
												/>
											)}
											<div className="flex-1">
												<p className="font-medium text-white">{track.name}</p>
												<p className="text-sm text-gray-300">
													{track.artists.map((a: any) => a.name).join(', ')} • {track.album.name}
												</p>
											</div>
										</div>
									))}
								</div>
							)}
							
							{/* Selected Track Display */}
							{selectedTrack && (
								<div className="p-3 bg-green-900/30 border border-green-500/50 rounded">
									<div className="flex items-center space-x-3">
										{selectedTrack.album.images[0] && (
											<img
												src={selectedTrack.album.images[0].url}
												alt={selectedTrack.album.name}
												className="w-12 h-12 rounded object-cover"
											/>
										)}
										<div>
											<p className="font-medium text-green-400">Selected: {selectedTrack.name}</p>
											<p className="text-sm text-gray-300">
												{selectedTrack.artists.map((a: any) => a.name).join(', ')}
											</p>
										</div>
									</div>
								</div>
							)}
						</div>
						
						<form onSubmit={handleSubmitRequest} className="space-y-4">
							<input
								type="text"
								placeholder="Your name"
								value={newRequest.guest_name}
								onChange={(e) => setNewRequest(prev => ({ ...prev, guest_name: e.target.value }))}
								className="w-full rounded border border-white/30 px-3 py-2 text-white bg-white/10 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-white/50"
								required
							/>
							<button
								type="submit"
								disabled={submitting || !selectedTrack}
								className="w-full bg-gradient-to-r from-blue-500 to-purple-600 text-white py-3 rounded-lg font-semibold hover:from-blue-600 hover:to-purple-700 disabled:opacity-50 transition-all disabled:opacity-50"
							>
								{submitting ? "Sending Request..." : "Send Request"}
							</button>
							{!selectedTrack && (
								<p className="text-sm text-yellow-300 text-center">
									Please search and select a song from Spotify first
								</p>
							)}
						</form>
					</div>
				)}

				{/* Vote Message */}
				{voteMessage && (
					<div className={`mb-4 p-3 rounded text-center ${
						voteMessage.startsWith('Error') 
							? 'bg-red-500/20 text-red-300 border border-red-500/30' 
							: 'bg-green-500/20 text-green-300 border border-green-500/30'
					}`}>
						{voteMessage}
					</div>
				)}

				{/* Debug Info - Hidden */}

				{/* Recent Requests */}
				{requests.length > 0 && (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6">
						<div className="text-center mb-4">
							<h3 className="text-xl font-semibold">🎵 Song Queue</h3>
							<div className="flex items-center justify-center space-x-2 mt-2">
								{hasOptimisticUpdates && (
									<span className="text-xs text-yellow-300 bg-yellow-900/30 px-2 py-1 rounded">
										⚡ Live Updates
									</span>
								)}
								<button
									onClick={loadDjData}
									className="text-xs text-blue-300 bg-blue-900/30 px-2 py-1 rounded hover:bg-blue-800/50 transition-colors"
									title="Refresh data from database"
								>
									🔄 Refresh
								</button>
							</div>
						</div>
						<p className="text-center text-gray-300 mb-4">
							Upvote a recently requested song to get it higher on the queue. 
							<span className="text-yellow-300"> Each guest can vote once per song.</span>
						</p>
						<div className="space-y-3">
							{requests.map((request, index) => (
								<div key={request.id} className="flex items-center justify-between p-4 bg-white/5 rounded border border-white/10">
									<div className="flex items-center space-x-4">
										<div className="text-sm text-gray-400 font-mono">
											#{index + 1}
										</div>
										<div>
											<p className="font-medium">{request.song_title}</p>
											<p className="text-sm text-gray-300">
												by {request.song_artist} • requested by {request.guest_name}
											</p>
											<div className="flex items-center space-x-4 mt-1">
												<span className={`px-2 py-1 rounded text-xs ${
													request.status === 'pending' ? 'bg-yellow-600' : 'bg-green-600'
												}`}>
													{request.status}
												</span>
												<span className="text-xs text-gray-400">
													Priority: {request.priority_score}
												</span>
											</div>
										</div>
									</div>
									
									{/* Voting Section */}
									<div className="flex items-center space-x-3">
										{guestVotes[request.id] ? (
											// Show voted message and vote counts when guest has voted
											<div className="flex items-center space-x-3">
												<span className="text-xs text-yellow-300 bg-yellow-900/30 px-2 py-1 rounded">
													{guestVotes[request.id] === 'up' ? '👍 Voted' : '👎 Voted'}
												</span>
												<div className="flex items-center space-x-2 text-sm text-gray-300">
													<span>👍 {request.upvotes}</span>
													<span>👎 {request.downvotes}</span>
												</div>
											</div>
										) : (
											// Show voting buttons when guest hasn't voted
											<div className="flex items-center space-x-2">
												<button
													onClick={() => handleVote(request.id, 'up')}
													disabled={voting?.id === request.id}
													className={`flex items-center space-x-1 px-2 py-1 rounded transition-colors ${
														voting?.id === request.id && voting?.type === 'up'
															? 'bg-gray-500 cursor-not-allowed' 
															: 'bg-green-600 hover:bg-green-700'
													}`}
													title="Upvote this song"
												>
													<span className="text-sm">👍</span>
													<span className="text-xs">{request.upvotes}</span>
												</button>
												<button
													onClick={() => handleVote(request.id, 'down')}
													disabled={voting?.id === request.id}
													className={`flex items-center space-x-1 px-2 py-1 rounded transition-colors ${
														voting?.id === request.id && voting?.type === 'down'
															? 'bg-gray-500 cursor-not-allowed' 
															: 'bg-red-600 hover:bg-red-700'
													}`}
													title="Downvote this song"
												>
													<span className="text-sm">👎</span>
													<span className="text-xs">{request.downvotes}</span>
												</button>
											</div>
										)}
										{voting?.id === request.id && (
											<span className="text-xs text-gray-300">Voting...</span>
										)}
									</div>
								</div>
							))}
						</div>
					</div>
				)}

				{/* Footer */}
				<div className="text-center mt-12 text-gray-400">
					<p>Powered by DJ Your Way</p>
				</div>
			</div>
		</div>
	);
}
