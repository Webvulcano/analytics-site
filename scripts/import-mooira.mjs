#!/usr/bin/env node
// One-off: imports the Mooira collection photos (already WebP, public/kollekcio-galeria/01..NN.webp)
// into the gallery module as a single "Kollekciók" category, and the existing testimonials
// (src/components/Testimonials.jsx) into the reviews module.
//
//   node scripts/import-mooira.mjs <eskuvoi-weboldal4 repo> [--run]
//
//   (default)  dry run: lists what would be imported, writes nothing
//   --run      upload + insert (refuses if the site already has gallery categories or reviews)
//
// Needs in .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY.

import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const BUCKET = "site-media";
const SITE_SLUG = "mooira";
const ALT = { hu: "Mooira menyasszonyi ruha" };

// A Testimonials.jsx `slides` tömbje (szó szerint, csak a szélek trimelve).
const REVIEWS = [
  { author: "Fanni", body: "A ruha egyszerűen varázslatos volt. Imádtam minden benne töltött percet. Igazi hercegnőnek éreztem magam benne. A násznép is áradozott róla, milyen szép. Csodát alkottál. Nagyon köszönöm neked!" },
  { author: "Noémi", body: "Szeretném még egyszer megköszönni, hogy elkészítetted az menyasszonyi ruhámat. Mindenki szerint csodaszép volt, és én is nagyon jól éreztem magam benne a nagy napunkon." },
  { author: "Dóra", body: "Tényleg nem lehetek elég hálás, hogy egy ilyen lényeges résszel hozzájárultál az esküvőnkhöz, és nagyon köszönöm a rám szánt időt és kedvességet az első találkozástól kezdve." },
  { author: "Dalma", body: "Hálásan köszönöm a gyönyörű menyasszonyi ruhámat! ❤️❤️ Fantasztikus és gyönyörű volt,  imádtam és mindenki más is odáig volt érte." },
  { author: "Dóra", body: "Egyszerűen meseszépnek éreztem magam és mindenki agyon dicsérte, hogy na ez igazán én vagyok ez a ruha, és én is ezt gondolom." },
  { author: "Adri", body: "Nagyon köszönöm mégegyszer a csodálatos ruhát 🥰 Gyönyörűnek éreztem magam benn egész nap. Szuperül bírta a terepet és a rengeteg táncot is.😁" },
];

const args = process.argv.slice(2);
const repo = args.find((a) => !a.startsWith("--"));
const RUN = args.includes("--run");
const dir = repo && join(repo, "public", "kollekcio-galeria");
if (!dir || !existsSync(dir)) {
  console.error("Használat: node scripts/import-mooira.mjs <eskuvoi-weboldal4 repo> [--run]");
  process.exit(1);
}

process.loadEnvFile(resolve(import.meta.dirname, "../.env.local"));
const target = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const kb = (n) => `${Math.round(n / 1024)} KB`;

const { data: site, error: e1 } = await target.from("sites").select("id, gallery, reviews").eq("slug", SITE_SLUG).single();
if (e1 || !site?.gallery || !site?.reviews) {
  console.error(`A(z) ${SITE_SLUG} site nem található, vagy nincs gallery/reviews a manifestjében (futtasd a sync-et).`);
  process.exit(1);
}

const [{ count: catCount }, { count: revCount }] = await Promise.all([
  target.from("gallery_categories").select("id", { count: "exact", head: true }).eq("site_id", site.id),
  target.from("reviews").select("id", { count: "exact", head: true }).eq("site_id", site.id),
]);
if (RUN && (catCount || revCount)) {
  console.error(`A site-nak már van ${catCount} galéria-kategóriája és ${revCount} véleménye — nem írok felül semmit.`);
  process.exit(1);
}

const files = readdirSync(dir).filter((f) => f.endsWith(".webp")).sort();
console.log(`Cél: ${SITE_SLUG} (${site.id}) — ${RUN ? "ÉLES FUTÁS" : "próbafutás, nem ír semmit"}`);
console.log(`Kollekció: ${files.length} kép · Vélemények: ${REVIEWS.length}\n`);

// ── Gallery ─────────────────────────────────────────────────────────────────
let catId = randomUUID();
if (RUN) {
  const { error } = await target
    .from("gallery_categories")
    .insert({ id: catId, site_id: site.id, slug: "kollekciok", title: { hu: "Kollekciók" }, position: 0 });
  if (error) throw new Error(`Kategória: ${error.message}`);
}

let total = 0;
let failures = 0;
for (const [i, f] of files.entries()) {
  try {
    const data = readFileSync(join(dir, f));
    const { width, height, format } = await sharp(data).metadata();
    if (format !== "webp") throw new Error(`nem WebP (${format})`);
    total += data.length;

    if (RUN) {
      const path = `${site.id}/gallery/${catId}/${randomUUID()}.webp`;
      const up = await target.storage
        .from(BUCKET)
        .upload(path, data, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
      if (up.error) throw new Error(`feltöltés: ${up.error.message}`);
      const { error } = await target.from("gallery_items").insert({
        site_id: site.id, category_id: catId, kind: "photo", path,
        width, height, bytes: data.length, alt: ALT, position: i,
      });
      if (error) {
        await target.storage.from(BUCKET).remove([path]);
        throw new Error(`sor: ${error.message}`);
      }
    }
    console.log(`  ${f}  ${width}×${height}, ${kb(data.length)}`);
  } catch (e) {
    failures++;
    console.error(`  ✗ ${f}: ${e.message}`);
  }
}
console.log(`Kollekció összesen: ${kb(total)}\n`);

// ── Reviews ─────────────────────────────────────────────────────────────────
for (const [i, r] of REVIEWS.entries()) {
  if (RUN) {
    const { error } = await target.from("reviews").insert({
      site_id: site.id, author: r.author, body: { hu: r.body.trim() }, rating: 5, visible: true, position: i,
    });
    if (error) {
      failures++;
      console.error(`  ✗ ${r.author}: ${error.message}`);
      continue;
    }
  }
  console.log(`  ★5 ${r.author}: ${r.body.slice(0, 60)}…`);
}

console.log(`\nHibák: ${failures}.`);
if (!RUN) console.log("Próbafutás volt — éles futás: --run");
