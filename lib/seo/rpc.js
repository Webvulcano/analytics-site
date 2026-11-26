import "server-only";

// Szerveroldali RPC-hívás. Service-role kulcs nincs: a publishable kulccsal hívott RPC-k a SEO_WRITER_SECRET-et ellenőrzik.
export async function rpc(name, body) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: process.env.SEO_WRITER_SECRET, ...body }),
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Adatbázis-hiba (${name}): ${res.status}`);
  return json;
}
