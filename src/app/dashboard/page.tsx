"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import QRCode from "qrcode";

type DjProfile = {
	id: string;
	user_id: string;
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

type Session = {
	id: string;
	dj_id: string;
	name: string;
	is_live: boolean;
	spotify_playlist_id: string | null;
	created_at: string;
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

export default function DashboardPage() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const [loading, setLoading] = useState(true);
	const [profile, setProfile] = useState<DjProfile | null>(null);
	const [sessions, setSessions] = useState<Session[]>([]);
	const [requests, setRequests] = useState<SongRequest[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const [qrCodeUrl, setQrCodeUrl] = useState<string>("");
	const [editingProfile, setEditingProfile] = useState(false);
	const [profileForm, setProfileForm] = useState({
		display_name: "",
		photo_url: "",
		website_url: "",
	});
	const [connectingSpotify, setConnectingSpotify] = useState(false);
	const [newSession, setNewSession] = useState({ name: "" });
	const [uploadingPhoto, setUploadingPhoto] = useState(false);

	// Handle URL parameters for success/error messages
	useEffect(() => {
		const errorMsg = searchParams.get('error');
		const successMsg = searchParams.get('success');
		const spotifyUser = searchParams.get('spotify_user');
		
		if (errorMsg) {
			setError(`Spotify connection failed: ${errorMsg}`);
			// Clear the error from URL
			router.replace('/dashboard', { scroll: false });
		}
		
		if (successMsg === 'spotify_connected' && spotifyUser) {
			setSuccess(`Successfully connected to Spotify as ${spotifyUser}!`);
			// Clear the success from URL
			router.replace('/dashboard', { scroll: false });
			// Reload profile data to show Spotify connection status
			loadProfileData();
		}
	}, [searchParams, router]);

	useEffect(() => {
		let isMounted = true;
		(async () => {
			const { data: authData } = await supabase.auth.getUser();
			const user = authData.user;
			if (!user) {
				router.replace("/login");
				return;
			}

			const { data: existing, error: fetchErr } = await supabase
				.from("djs")
				.select("*")
				.eq("user_id", user.id)
				.single();

			if (fetchErr && fetchErr.code !== "PGRST116") {
				if (!isMounted) return;
				setError(fetchErr.message);
				setLoading(false);
				return;
			}

			let created: DjProfile | null = null;
			if (!existing) {
				const displayName = user.user_metadata?.full_name || user.email?.split("@")[0] || "DJ";
				const baseSlug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
				const uniqueSlug = `${baseSlug}-${user.id.slice(0, 6)}`;
				const { data: newProfile, error: insertErr } = await supabase
					.from("djs")
					.insert({
						user_id: user.id,
						display_name: displayName,
						slug: uniqueSlug,
					})
					.select("*")
					.single();
				if (insertErr) {
					if (!isMounted) return;
					setError(insertErr.message);
					setLoading(false);
					return;
				}
				created = newProfile as DjProfile;
				if (isMounted) {
					setProfile(created);
					setProfileForm({
						display_name: created.display_name,
						photo_url: created.photo_url || "",
						website_url: created.website_url || "",
					});
				}
			} else {
				if (isMounted) {
					setProfile(existing as DjProfile);
					setProfileForm({
						display_name: existing.display_name,
						photo_url: existing.photo_url || "",
						website_url: existing.website_url || "",
					});
				}
			}

			// Load sessions
			if (existing || created) {
				const djId = existing ? existing.id : created?.id;
				if (djId) {
					const { data: sessionData } = await supabase
						.from("sessions")
						.select("*")
						.eq("dj_id", djId)
						.order("created_at", { ascending: false });
					if (isMounted && sessionData) {
						setSessions(sessionData);
					}
					
					// Load requests for all sessions
					const { data: requestsData } = await supabase
						.from("requests")
						.select("*")
						.in("session_id", sessionData?.map(s => s.id) || [])
						.order("priority_score", { ascending: false })
						.order("created_at", { ascending: true });
					if (isMounted && requestsData) {
						setRequests(requestsData);
					}
				}
			}

			if (isMounted) setLoading(false);
		})();
		return () => {
			isMounted = false;
		};
	}, [router]);

	const generateQRCode = useCallback(async () => {
		if (!profile) return;
		try {
			const url = `${window.location.origin}/dj/${profile.slug}`;
			const qrDataUrl = await QRCode.toDataURL(url);
			setQrCodeUrl(qrDataUrl);
		} catch (err) {
			console.error("Error generating QR code:", err);
		}
	}, [profile]);

	useEffect(() => {
		if (profile) {
			generateQRCode();
		}
	}, [profile, generateQRCode]);

	const uploadPhoto = async (file: File, type: 'profile' | 'session') => {
		if (!profile) return null;
		
		const fileExt = file.name.split('.').pop();
		const fileName = `${type}-${profile.id}-${Date.now()}.${fileExt}`;
		const filePath = `${type}s/${fileName}`;

		const { error: uploadError } = await supabase.storage
			.from('dj-photos')
			.upload(filePath, file);

		if (uploadError) {
			setError(uploadError.message);
			return null;
		}

		const { data: { publicUrl } } = supabase.storage
			.from('dj-photos')
			.getPublicUrl(filePath);

		return publicUrl;
	};

	const handleProfileUpdate = async () => {
		if (!profile) return;
		setLoading(true);
		const { error: updateErr } = await supabase
			.from("djs")
			.update({
				display_name: profileForm.display_name,
				photo_url: profileForm.photo_url || null,
				website_url: profileForm.website_url || null,
			})
			.eq("id", profile.id);

		if (updateErr) {
			setError(updateErr.message);
		} else {
			setProfile(prev => prev ? { ...prev, ...profileForm } : null);
			setEditingProfile(false);
		}
		setLoading(false);
	};

	const handleSpotifyConnect = async () => {
		setConnectingSpotify(true);
		try {
			console.log('Initiating Spotify connection...');
			console.log('Making request to /api/auth/spotify...');
			
			// Get the current session token
			const { data: { session } } = await supabase.auth.getSession();
			if (!session) {
				setError('No active session found. Please log in again.');
				return;
			}
			
			console.log('Session found, making authenticated request...');
			
			const response = await fetch('/api/auth/spotify', {
				headers: {
					'Authorization': `Bearer ${session.access_token}`
				}
			});
			
			console.log('Response status:', response.status);
			console.log('Response headers:', Object.fromEntries(response.headers.entries()));
			
			if (!response.ok) {
				const errorText = await response.text();
				console.error('Response not OK:', response.status, errorText);
				setError(`Spotify connection failed: ${response.status} - ${errorText}`);
				return;
			}
			
			const data = await response.json();
			console.log('Spotify auth response:', data);
			
			if (data.authUrl) {
				console.log('Redirecting to Spotify OAuth:', data.authUrl);
				// Redirect to Spotify OAuth
				window.location.href = data.authUrl;
			} else if (data.error) {
				console.error('Error in response:', data.error);
				setError(`Spotify error: ${data.error}`);
			} else {
				console.error('No auth URL in response:', data);
				setError('Failed to initiate Spotify connection - no auth URL');
			}
		} catch (error) {
			console.error('Spotify connection error:', error);
			setError(`Failed to connect to Spotify: ${error}`);
		} finally {
			setConnectingSpotify(false);
		}
	};

	const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>, type: 'profile' | 'session') => {
		const file = event.target.files?.[0];
		if (!file) return;

		if (type === 'profile') {
			setUploadingPhoto(true);
			const photoUrl = await uploadPhoto(file, 'profile');
			if (photoUrl) {
				setProfileForm(prev => ({ ...prev, photo_url: photoUrl }));
			}
			setUploadingPhoto(false);
		} else {
			// This function is no longer used for session photos
		}
	};

	const handleCreateSession = async () => {
		if (!profile || !newSession.name.trim()) return;
		setLoading(true);
		
		try {
			// Create the session first
			const { data: session, error: createErr } = await supabase
				.from("sessions")
				.insert({
					dj_id: profile.id,
					name: newSession.name,
				})
				.select("*")
				.single();

			if (createErr) {
				setError(createErr.message);
				return;
			}

			// If DJ has Spotify connected, create a playlist
			if (profile.spotify_access_token && profile.spotify_user_id) {
				try {
					const response = await fetch('/api/spotify/playlists/create', {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
						},
						body: JSON.stringify({
							sessionId: session.id,
							sessionName: newSession.name,
							djId: profile.id
						}),
					});

					if (response.ok) {
						const { playlistId } = await response.json();
						// Update session with playlist ID
						await supabase
							.from("sessions")
							.update({ spotify_playlist_id: playlistId })
							.eq("id", session.id);
					}
				} catch (playlistError) {
					console.error('Failed to create Spotify playlist:', playlistError);
					// Session was created but playlist creation failed
				}
			}

			setSessions(prev => [session, ...prev]);
			setNewSession({ name: "" });
		} catch (error) {
			console.error('Session creation error:', error);
			setError('Failed to create session');
		} finally {
			setLoading(false);
		}
	};

	const toggleSessionLive = async (sessionId: string, currentLive: boolean) => {
		setLoading(true);
		const { error: updateErr } = await supabase
			.from("sessions")
			.update({ is_live: !currentLive })
			.eq("id", sessionId);

		if (updateErr) {
			setError(updateErr.message);
		} else {
			setSessions(prev => prev.map(s => 
				s.id === sessionId ? { ...s, is_live: !currentLive } : s
			));
		}
		setLoading(false);
	};

	const handleDeleteRequest = async (requestId: string) => {
		if (!confirm('Are you sure you want to delete this song request?')) {
			return;
		}

		try {
			// Get the request details first to check if it has a track_uri
			const { data: requestData } = await supabase
				.from("requests")
				.select("track_uri, session_id")
				.eq("id", requestId)
				.single();

			if (requestData?.track_uri) {
				// Remove the track from Spotify playlist if it exists
				const { data: sessionData } = await supabase
					.from("sessions")
					.select("spotify_playlist_id")
					.eq("id", requestData.session_id)
					.single();

				if (sessionData?.spotify_playlist_id) {
					try {
						await fetch('/api/spotify/playlists/remove-track', {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({
								playlistId: sessionData.spotify_playlist_id,
								trackUri: requestData.track_uri
							})
						});
					} catch (error) {
						console.error('Failed to remove track from Spotify playlist:', error);
					}
				}
			}

			// Delete the request from database
			const { error: deleteErr } = await supabase
				.from("requests")
				.delete()
				.eq("id", requestId);

			if (deleteErr) {
				setError(`Failed to delete request: ${deleteErr.message}`);
			} else {
				// Remove from local state
				setRequests(prev => prev.filter(r => r.id !== requestId));
				setSuccess('Song request deleted successfully');
				setTimeout(() => setSuccess(null), 3000);
			}
		} catch (error) {
			setError('Failed to delete request');
		}
	};

	const handleReorderPlaylist = async (sessionId: string) => {
		try {
			setLoading(true);
			
			const response = await fetch('/api/spotify/playlists/reorder', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sessionId })
			});

			if (!response.ok) {
				const errorData = await response.json();
				setError(`Failed to reorder playlist: ${errorData.error || 'Unknown error'}`);
			} else {
				const result = await response.json();
				setSuccess(`Playlist reordered successfully! ${result.message}`);
				setTimeout(() => setSuccess(null), 5000);
			}
		} catch (error) {
			setError('Failed to reorder playlist');
		} finally {
			setLoading(false);
		}
	};

	const loadProfileData = useCallback(async () => {
		const { data: authData } = await supabase.auth.getUser();
		const user = authData.user;
		if (!user) {
			router.replace("/login");
			return;
		}

		const { data: existing, error: fetchErr } = await supabase
			.from("djs")
			.select("*")
			.eq("user_id", user.id)
			.single();

		if (fetchErr && fetchErr.code !== "PGRST116") {
			setError(fetchErr.message);
			setLoading(false);
			return;
		}

		let created: DjProfile | null = null;
		if (!existing) {
			const displayName = user.user_metadata?.full_name || user.email?.split("@")[0] || "DJ";
			const baseSlug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
			const uniqueSlug = `${baseSlug}-${user.id.slice(0, 6)}`;
			const { data: newProfile, error: insertErr } = await supabase
				.from("djs")
				.insert({
					user_id: user.id,
					display_name: displayName,
					slug: uniqueSlug,
				})
				.select("*")
				.single();
			if (insertErr) {
				setError(insertErr.message);
				setLoading(false);
				return;
			}
			created = newProfile as DjProfile;
			setProfile(created);
			setProfileForm({
				display_name: created.display_name,
				photo_url: created.photo_url || "",
				website_url: created.website_url || "",
			});
		} else {
			setProfile(existing as DjProfile);
			setProfileForm({
				display_name: existing.display_name,
				photo_url: existing.photo_url || "",
				website_url: existing.website_url || "",
			});
		}

		// Load sessions
		if (existing || created) {
			const djId = existing ? existing.id : created?.id;
			if (djId) {
				const { data: sessionData } = await supabase
					.from("sessions")
					.select("*")
					.eq("dj_id", djId)
					.order("created_at", { ascending: false });
				if (sessionData) {
					setSessions(sessionData);
				}
				
				// Load requests for all sessions
				const { data: requestsData } = await supabase
					.from("requests")
					.select("*")
					.in("session_id", sessionData?.map(s => s.id) || [])
					.order("priority_score", { ascending: false })
					.order("created_at", { ascending: true });
				if (requestsData) {
					setRequests(requestsData);
				}
			}
		}

		setLoading(false);
	}, [router]);

	useEffect(() => {
		if (profile) {
			generateQRCode();
		}
	}, [profile, generateQRCode]);


	if (loading) {
		return (
			<div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white">
				<p>Loading...</p>
			</div>
		);
	}

	if (error) {
		return (
			<div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white">
				<p className="text-red-400">{error}</p>
			</div>
		);
	}

	if (!profile) return null;

	return (
		<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white">
			<div className="max-w-4xl mx-auto p-6">
				{/* Success Message */}
				{success && (
					<div className="mb-6 p-4 bg-green-600/20 border border-green-500/30 rounded-lg">
						<p className="text-green-400 text-center">{success}</p>
					</div>
				)}

				{/* Header */}
				<div className="flex justify-between items-center mb-8">
					<div className="flex items-center space-x-6">
						<h1 className="text-3xl font-bold">DJ Dashboard</h1>
						<button
							onClick={() => router.push('/whats-hot')}
							className="px-4 py-2 bg-gradient-to-r from-orange-500 to-red-500 text-white rounded-lg hover:from-orange-600 hover:to-red-600 transition-all duration-200 transform hover:scale-105"
						>
							🔥 What's Hot
						</button>
					</div>
					<button
						onClick={async () => {
							await supabase.auth.signOut();
							router.replace("/login");
						}}
						className="px-4 py-2 rounded bg-white/10 backdrop-blur-sm hover:bg-white/20 transition-colors"
					>
						Sign out
					</button>
				</div>

				{/* Profile Section */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
					<div className="flex justify-between items-center mb-6">
						<h2 className="text-2xl font-semibold">Profile</h2>
						<button
							onClick={() => setEditingProfile(!editingProfile)}
							className="px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
						>
							{editingProfile ? "Cancel" : "Edit"}
						</button>
					</div>

					{editingProfile ? (
						<form onSubmit={(e) => { e.preventDefault(); handleProfileUpdate(); }} className="space-y-4">
							<div>
								<label className="block text-sm font-medium mb-2">Display Name</label>
								<input
									type="text"
									value={profileForm.display_name}
									onChange={(e) => setProfileForm(prev => ({ ...prev, display_name: e.target.value }))}
									className="w-full rounded border px-3 py-2 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
									required
								/>
							</div>
							<div>
								<label className="block text-sm font-medium mb-2">Profile Photo</label>
								<div className="flex items-center space-x-4">
									{profileForm.photo_url && (
										<img 
											src={profileForm.photo_url} 
											alt="Profile" 
											className="w-16 h-16 rounded object-cover"
										/>
									)}
									<div>
										<input
											type="file"
											accept="image/*"
											onChange={(e) => handlePhotoUpload(e, 'profile')}
											className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
										/>
										{uploadingPhoto && <p className="text-sm text-gray-300 mt-1">Uploading...</p>}
									</div>
								</div>
							</div>
							<div>
								<label className="block text-sm font-medium mb-2">Website URL</label>
								<input
									type="url"
									value={profileForm.website_url}
									onChange={(e) => setProfileForm(prev => ({ ...prev, website_url: e.target.value }))}
									className="w-full rounded border px-3 py-2 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
								/>
							</div>
							<button
								type="submit"
								className="px-4 py-2 rounded bg-green-600 text-white hover:bg-green-700 transition-colors"
							>
								Save Changes
							</button>
						</form>
					) : (
						<div className="space-y-4">
							<div className="flex items-center space-x-4">
								{profile.photo_url && (
									<img 
										src={profile.photo_url} 
										alt="Profile" 
										className="w-20 h-20 rounded-full object-cover"
									/>
								)}
								<div>
									<h3 className="text-xl font-semibold">{profile.display_name}</h3>
									<p className="text-gray-300">Slug: {profile.slug}</p>
									{profile.website_url && (
										<a
											href={profile.website_url}
											target="_blank"
											rel="noopener noreferrer"
											className="text-blue-300 hover:text-blue-200 underline text-sm"
										>
											Website
										</a>
									)}
								</div>
							</div>
							<div className="flex items-center space-x-2">
								<span className="text-lg">⭐ {profile.average_rating.toFixed(1)}</span>
								<span className="text-gray-300">Average Rating</span>
							</div>
						</div>
					)}
				</div>

				{/* Spotify Connection Section */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
					<h2 className="text-xl font-semibold mb-4">🎵 Spotify Integration</h2>
					{profile.spotify_user_id ? (
						<div className="text-center">
							<div className="flex items-center justify-center space-x-2 text-green-400 mb-4">
								<span>🎵</span>
								<span>Connected to Spotify</span>
							</div>
							<p className="text-sm text-gray-300 mb-4">
								Your sessions will automatically create Spotify playlists for guest requests.
							</p>
						</div>
					) : (
						<div className="text-center">
							<p className="text-sm text-gray-300 mb-4">
								Connect your Spotify account to automatically create playlists for your sessions.
							</p>
							<button
								onClick={handleSpotifyConnect}
								disabled={connectingSpotify}
								className={`px-6 py-3 rounded transition-colors ${
									connectingSpotify
										? 'bg-gray-500 cursor-not-allowed'
										: 'bg-green-600 hover:bg-green-700'
								} text-white font-semibold`}
							>
								{connectingSpotify ? 'Connecting...' : '🎵 Connect Spotify'}
							</button>
						</div>
					)}
				</div>

				{/* QR Code Section */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6 mb-8">
					<h2 className="text-xl font-semibold mb-4">Your Landing Page QR Code</h2>
					<div className="flex items-center space-x-6">
						{qrCodeUrl && (
							<img src={qrCodeUrl} alt="QR Code" className="w-32 h-32" />
						)}
						<div>
							<p className="text-sm text-gray-300 mb-2">Guests can scan this QR code to access your landing page:</p>
							<p className="font-mono text-blue-300">{`${window.location.origin}/dj/${profile.slug}`}</p>
						</div>
					</div>
				</div>

				{/* Sessions Section */}
				<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6">
					<h2 className="text-xl font-semibold mb-4">Sessions</h2>
					
					{/* Create New Session */}
					<form onSubmit={(e) => { e.preventDefault(); handleCreateSession(); }} className="mb-6 p-4 border border-white/20 rounded">
						<h3 className="font-medium mb-3">Create New Session</h3>
						<div className="space-y-4">
							<input
								type="text"
								placeholder="Session name"
								value={newSession.name}
								onChange={(e) => setNewSession(prev => ({ ...prev, name: e.target.value }))}
								className="w-full rounded border px-3 py-2 text-black focus:outline-none focus:ring-2 focus:ring-blue-500"
								required
							/>
							<button
								type="submit"
								className="px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
							>
								Create
							</button>
						</div>
					</form>

					{/* Sessions List */}
					<div className="space-y-3">
						{sessions.map((session) => (
							<div key={session.id} className="flex items-center justify-between p-3 border border-white/20 rounded">
								<div>
									<h4 className="font-medium">{session.name}</h4>
									<p className="text-sm text-gray-300">
										{session.is_live ? "🟢 Live" : "⚫ Inactive"}
									</p>
									{session.is_live && session.spotify_playlist_id && (
										<p className="text-xs text-green-400 mt-1">
											🎵 Spotify Playlist Active
										</p>
									)}
								</div>
								<div className="flex items-center space-x-2">
									{session.is_live && session.spotify_playlist_id && (
										<button
											onClick={() => handleReorderPlaylist(session.id)}
											className="px-3 py-1 bg-purple-600 text-white text-xs rounded hover:bg-purple-700 transition-colors"
											title="Reorder playlist based on current voting"
										>
											🔄 Reorder
										</button>
									)}
									<button
										onClick={() => toggleSessionLive(session.id, session.is_live)}
										className={`px-3 py-1 rounded transition-colors ${
											session.is_live 
												? "bg-red-600 text-white hover:bg-red-700" 
												: "bg-green-600 text-white hover:bg-green-700"
										}`}
									>
										{session.is_live ? "Stop" : "Go Live"}
									</button>
								</div>
							</div>
						))}
						{sessions.length === 0 && (
							<p className="text-gray-400 text-center py-4">No sessions yet. Create your first one above!</p>
						)}
					</div>
				</div>

				{/* Requests Section */}
				{requests.length > 0 && (
					<div className="bg-white/10 backdrop-blur-sm rounded-lg p-6">
						<h2 className="text-xl font-semibold mb-4">Song Requests</h2>
						<div className="space-y-3">
							{requests.map((request, index) => (
								<div key={request.id} className="flex items-center justify-between p-3 border border-white/20 rounded">
									<div className="flex items-center space-x-4">
										<div className="text-sm text-gray-300 font-mono">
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
									
									{/* Vote Counts and Actions */}
									<div className="flex items-center space-x-3">
										<div className="flex items-center space-x-2">
											<span className="text-green-400 text-sm">👍 {request.upvotes}</span>
											<span className="text-red-400 text-sm">👎 {request.downvotes}</span>
										</div>
										<button
											onClick={() => handleDeleteRequest(request.id)}
											className="px-2 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700 transition-colors"
											title="Delete this request"
										>
											🗑️
										</button>
									</div>
								</div>
							))}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}

