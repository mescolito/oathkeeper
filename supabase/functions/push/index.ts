// push-v1: phone notifications for Oathkeeper party news.
// GET  -> {key}: the public signing key the app subscribes with (the key pair is made here on first use and kept in push_keys, which only the server can read)
// POST {t, id} -> sent by a database trigger for each new party event or chat message. The row is read and claimed here with the server key,
//                 so a ping only ever sends a real, recent row, once. Party-mates who have the app open on screen right now are skipped.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
// the server key: the new-style secret key if the project has one, else the legacy service role key (both are set by Supabase itself)
const KEY = (() => { try { const j = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return j.default || Object.values(j)[0]; } catch (_e) { return ""; } })() as string || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(URL_, KEY, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const HUNT: Record<string, string> = {
  h_wyrm: "The Spiral Wyrm", h_moth: "The Doomscroll Moth", h_golem: "The Clutter Golem", h_mimic: "The Vending Mimic", h_sculptor: "The Self-Carving Sculptor",
  h_owl: "The Insomniowl", h_kraken: "The Inbox Kraken", h_think: "The Overthinker", h_mirror: "The Comparison Mirror", h_spider: "The Busywork Spider",
  h_apathy: "Apathy, the Grey Colossus", h_pileup: "The Pile-Up",
};
const hn = (k: string) => HUNT[k] || "a monster";
// the same wording as the in-app notices (partylive-v1)
const TEXT: Record<string, (n: string, d: any) => [string, string]> = {
  hpropose: (n, d) => ["New bounty", `${n} posted a bounty: ${hn(d.kind)}`],
  hopen: (_n, d) => ["Hunt paid for", `${hn(d.kind)} is paid for. Tap to join.`],
  hjoin: (n, d) => ["Hunt", `${n} joined the hunt for ${hn(d.kind)}`],
  hstart: (_n, d) => ["The hunt begins", `The hunt for ${hn(d.kind)} has begun`],
  hwin: (_n, d) => ["Victory", `The party beat ${hn(d.kind)}!`],
  hcancel: (n, d) => ["Hunt called off", `${n} called off ${hn(d.kind)}. Tokens refunded.`],
  join: (n) => ["Party", `${n} joined the party`],
  leave: (n) => ["Party", `${n} left the party`],
};

async function keys() {
  const { data, error } = await db.from("push_keys").select("pub, priv").eq("id", 1).maybeSingle();
  if (error) throw new Error("keys read: " + error.message);
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const { error: e2 } = await db.from("push_keys").upsert({ id: 1, pub: k.publicKey, priv: k.privateKey }, { onConflict: "id", ignoreDuplicates: true });
  if (e2) throw new Error("keys write: " + e2.message);
  const { data: again } = await db.from("push_keys").select("pub, priv").eq("id", 1).single();   // whoever won a race, use the stored pair
  return again!;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (req.method === "GET") return json({ key: (await keys()).pub });
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const { t, id } = await req.json();
    if ((t !== "party_events" && t !== "party_chat") || !Number.isFinite(+id)) return json({ ok: false });
    const since = new Date(Date.now() - 5 * 60000).toISOString();
    // claim the row: only a fresh, unpushed one, and only once
    const { data: row } = await db.from(t).update({ pushed_at: new Date().toISOString() }).eq("id", +id).is("pushed_at", null).gte("created_at", since).select("*").maybeSingle();
    if (!row) return json({ ok: true, skipped: "claimed or old" });
    let title = "", body = "", tag = "party";
    const { data: who } = await db.from("profiles").select("name").eq("user_id", row.user_id).maybeSingle();
    const name = (who && who.name) || "A party-mate";
    if (t === "party_chat") { title = name; body = String(row.body || "").slice(0, 140); tag = "party-chat"; }
    else {
      const f = TEXT[row.kind]; if (!f) return json({ ok: true, skipped: "kind" });
      if (row.kind === "hopen") {   // a bounty posted already paid sends both events: keep the first
        const { count } = await db.from("party_events").select("id", { count: "exact", head: true }).eq("kind", "hpropose").eq("party_id", row.party_id).eq("data->>hunt", (row.data || {}).hunt || "");
        if (count) return json({ ok: true, skipped: "paired" });
      }
      [title, body] = f(name, row.data || {}); tag = "party-" + row.kind;
    }
    const { data: mates } = await db.from("party_members").select("user_id").eq("party_id", row.party_id).neq("user_id", row.user_id);
    const ids = (mates || []).map((m: any) => m.user_id); if (!ids.length) return json({ ok: true, sent: 0 });
    const fresh = new Date(Date.now() - 90000).toISOString();
    const { data: subs } = await db.from("push_subs").select("*").in("user_id", ids);
    const k = await keys(); webpush.setVapidDetails("https://mescolito.github.io/oathkeeper/", k.pub, k.priv);
    const msg = JSON.stringify({ title, body, tag, go: t === "party_chat" ? "chat" : (row.kind === "join" || row.kind === "leave" ? "members" : "hunts") });
    let sent = 0;
    await Promise.all((subs || []).filter((s: any) => !(s.seen_at && s.seen_at > fresh)).map(async (s: any) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, msg, { TTL: 6 * 3600, urgency: "normal" }); sent++; }
      catch (e: any) { if (e && (e.statusCode === 404 || e.statusCode === 410)) await db.from("push_subs").delete().eq("endpoint", s.endpoint); }   // the device unsubscribed
    }));
    return json({ ok: true, sent });
  } catch (e) { return json({ ok: false, error: String(e) }, 500); }
});
