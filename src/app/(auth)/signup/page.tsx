"use client";

import { useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";

export default function SignupPage() {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setMessage(null);
		setError(null);
		const { error: signUpError } = await supabase.auth.signUp({
			email,
			password,
		});
		if (signUpError) {
			setError(signUpError.message);
		} else {
			setMessage("Check your email to confirm your account.");
		}
		setLoading(false);
	}

	return (
		<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white flex items-center justify-center px-4">
			<div className="w-full max-w-md bg-white/10 backdrop-blur-sm p-8 rounded-lg border border-white/20 shadow-xl">
				<div className="text-center mb-8">
					<h1 className="text-3xl font-bold mb-2">🎵 DJ Your Way</h1>
					<p className="text-gray-300">Create your DJ profile</p>
				</div>
				
				<form onSubmit={handleSubmit} className="space-y-6">
					<div>
						<label className="block text-sm font-medium mb-2">Email</label>
						<input
							type="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							className="w-full rounded border border-white/20 px-4 py-3 bg-white/10 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
							placeholder="Enter your email"
							required
						/>
					</div>
					<div>
						<label className="block text-sm font-medium mb-2">Password</label>
						<input
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							className="w-full rounded border border-white/20 px-4 py-3 bg-white/10 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
							placeholder="Enter your password"
							required
							minLength={6}
						/>
					</div>
					<button
						type="submit"
						className="w-full bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 rounded-lg font-semibold hover:from-blue-700 hover:to-purple-700 disabled:opacity-50 transition-all duration-200 transform hover:scale-105"
						disabled={loading}
					>
						{loading ? "Creating account..." : "🎵 Sign up"}
					</button>
				</form>
				
				{message && (
					<div className="mt-6 p-4 bg-green-600/20 border border-green-500/30 rounded-lg">
						<p className="text-green-400 text-center">{message}</p>
					</div>
				)}
				{error && (
					<div className="mt-6 p-4 bg-red-600/20 border border-red-500/30 rounded-lg">
						<p className="text-red-400 text-center">{error}</p>
					</div>
				)}
				
				<div className="mt-8 text-center">
					<p className="text-gray-300">
						Already have an account?{" "}
						<Link href="/login" className="text-blue-300 hover:text-blue-200 underline transition-colors">
							Log in
						</Link>
					</p>
				</div>
			</div>
		</div>
	);
}


