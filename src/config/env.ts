export const ENV = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
  supabaseAnonKey:
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '',
  extraPlatformsFlag:
    (import.meta.env.VITE_ENABLE_EXTRA_PLATFORMS as string | undefined) === 'true'
};
