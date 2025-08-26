import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

// Debug logging
console.log('Supabase Client Debug:', {
	hasUrl: !!supabaseUrl,
	hasKey: !!supabaseAnonKey,
	urlLength: supabaseUrl?.length,
	keyLength: supabaseAnonKey?.length,
	urlStart: supabaseUrl?.substring(0, 20),
	keyStart: supabaseAnonKey?.substring(0, 20)
});

if (!supabaseUrl || !supabaseAnonKey) {
	// eslint-disable-next-line no-console
	console.warn('Supabase env vars are missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

