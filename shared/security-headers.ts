export function frontendSecurityHeaders(
  supabaseUrl = "https://faednefckmaiitumokki.supabase.co",
) {
  let origin = "https://faednefckmaiitumokki.supabase.co";
  try {
    origin = new URL(supabaseUrl).origin;
  } catch {}
  return {
    "Content-Security-Policy": `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' ${origin} ${origin.replace(/^http/, "ws")}; frame-src 'self' ${origin} https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://docs.google.com https://drive.google.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  };
}
