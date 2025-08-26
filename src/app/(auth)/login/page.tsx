"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

export default function LoginPage() {
	const router = useRouter();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setLoading(true);
		setError(null);
		const { error: signInError } = await supabase.auth.signInWithPassword({
			email,
			password,
		});
		if (signInError) {
			setError(signInError.message);
			setLoading(false);
			return;
		}
		router.push("/dashboard");
	}

	return (
		<div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 text-white flex items-center justify-center px-4">
			<div className="w-full max-w-md bg-white/10 backdrop-blur-sm p-8 rounded-lg border border-white/20 shadow-xl">
				<div className="text-center mb-8">
					<h1 className="text-3xl font-bold mb-2">🎵 DJ Your Way</h1>
					<p className="text-gray-300">Welcome back!</p>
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
						{loading ? "Logging in..." : "🎵 Log in"}
					</button>
				</form>
				
				{error && (
					<div className="mt-6 p-4 bg-red-600/20 border border-red-500/30 rounded-lg">
						<p className="text-red-400 text-center">{error}</p>
					</div>
				)}
				
				<div className="mt-8 text-center">
					<p className="text-gray-300">
						No account?{" "}
						<Link href="/signup" className="text-blue-300 hover:text-blue-200 underline transition-colors">
							Sign up
						</Link>
					</p>
				</div>
			</div>
		</div>
	);
}

