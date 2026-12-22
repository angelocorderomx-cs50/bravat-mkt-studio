/** En Vercel y con credenciales parciales, la ausencia del modo demo exige Auth. */
export function isDemo(): boolean {
  const mode = (typeof window === "undefined" ? process.env.DEMO_MODE : undefined) ?? process.env.NEXT_PUBLIC_DEMO_MODE;
  if (mode) return mode === "true";
  return (
    process.env.NEXT_PUBLIC_IS_VERCEL !== "1" &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
