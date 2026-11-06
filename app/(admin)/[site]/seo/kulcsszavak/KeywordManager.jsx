"use client";

import { useState, useTransition } from "react";
import { isValidKeyword, MAX_KEYWORDS, normalizeKeyword } from "@/lib/seo/suggest";
import { requestSeoSuggestions, saveSeoKeywords } from "../actions";

const CARD = "space-y-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const INPUT = "min-w-0 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 dark:border-zinc-700 dark:bg-zinc-950";
const PRIMARY = "cursor-pointer rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white outline-none hover:bg-zinc-700 focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200";
const SECONDARY = "cursor-pointer rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

const nf = new Intl.NumberFormat("hu-HU");
const usd = new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 3 });
const dateFmt = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric", timeZone: "Europe/Budapest" });
const formatDate = (value) => dateFmt.format(new Date(value));

function rankText(measurement) {
  if (!measurement?.measured_at) return "Még nincs mérve";
  const where = measurement.rank === null ? "Nincs a top 20-ban" : `${measurement.rank}. hely`;
  return `${where} · ${formatDate(measurement.measured_at)}`;
}

function KeywordRow({ keyword, measurement, volume, onRemove }) {
  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="break-words font-medium">{keyword}</p>
        <p className="text-xs text-zinc-500">{rankText(measurement)}</p>
      </div>
      {volume !== null && volume !== undefined && (
        <span className="shrink-0 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">{nf.format(volume)} keresés/hó</span>
      )}
      <button
        type="button"
        aria-label={`${keyword} törlése a listáról`}
        onClick={() => onRemove(keyword)}
        className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-zinc-500 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-zinc-500 dark:hover:bg-zinc-800"
      >
        ✕
      </button>
    </li>
  );
}

function Notice({ notice }) {
  if (!notice) return null;
  return (
    <p role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-400"}`}>
      {notice.text}
    </p>
  );
}

function SuggestionSummary({ suggestions, location }) {
  const source = suggestions.source === "site" ? "a weboldalból" : `ezekből: ${suggestions.seeds.join(", ")}`;
  return (
    <p className="text-xs text-zinc-500">
      Utolsó kérés: {formatDate(suggestions.created_at)}, {source}. Számlázott költség: {usd.format(suggestions.cost)} USD. A keresésszám országos, a helyezést {location} környékéről méri a rendszer.
    </p>
  );
}

export function KeywordManager({ slug, siteUrl, settings }) {
  const [saved, setSaved] = useState(settings.keywords);
  const [draft, setDraft] = useState(settings.keywords);
  const [manual, setManual] = useState("");
  const [seedText, setSeedText] = useState("");
  const [suggestions, setSuggestions] = useState(settings.suggestions);
  const [listNotice, setListNotice] = useState(null);
  const [askNotice, setAskNotice] = useState(null);
  const [saving, startSaving] = useTransition();
  const [asking, startAsking] = useTransition();

  const measurements = new Map(settings.measurements.map((row) => [row.keyword, row]));
  const suggested = new Map((suggestions?.items ?? []).map((item) => [item.keyword, item.volume]));
  const volumeOf = (keyword) => measurements.get(keyword)?.volume ?? suggested.get(keyword) ?? null;
  const full = draft.length >= MAX_KEYWORDS;
  const changed = draft.length !== saved.length || draft.some((keyword, index) => keyword !== saved[index]);
  const hasSeeds = seedText.trim().length > 0;

  const remove = (keyword) => setDraft((list) => list.filter((item) => item !== keyword));
  const add = (keyword) => setDraft((list) => (list.includes(keyword) || list.length >= MAX_KEYWORDS ? list : [...list, keyword]));

  const addManual = (event) => {
    event.preventDefault();
    const keyword = normalizeKeyword(manual);
    if (!isValidKeyword(keyword)) {
      setListNotice({ error: true, text: "Legfeljebb 80 karakteres szöveget adj meg." });
      return;
    }
    if (full) {
      setListNotice({ error: true, text: `A lista legfeljebb ${MAX_KEYWORDS} kulcsszót tartalmazhat.` });
      return;
    }
    setListNotice(null);
    add(keyword);
    setManual("");
  };

  const save = () => {
    setListNotice(null);
    startSaving(async () => {
      try {
        const result = await saveSeoKeywords(slug, draft);
        if (result.error) {
          setListNotice({ error: true, text: result.error });
          return;
        }
        setSaved(result.keywords);
        setDraft(result.keywords);
        setListNotice({ error: false, text: "Mentve. Az új kulcsszavakat a következő havi futás méri." });
      } catch {
        setListNotice({ error: true, text: "A mentés nem sikerült." });
      }
    });
  };

  const ask = () => {
    setAskNotice(null);
    startAsking(async () => {
      try {
        const result = await requestSeoSuggestions(slug, seedText);
        if (result.error) {
          setAskNotice({ error: true, text: result.error });
          return;
        }
        setSuggestions(result.suggestions);
        if (result.unsaved) setAskNotice({ error: true, text: "A javaslatokat nem sikerült elmenteni, újratöltés után eltűnnek." });
      } catch {
        setAskNotice({ error: true, text: "A javaslatkérés nem sikerült. Nézd meg a költséget a DataForSEO-fiókban, mielőtt újrapróbálod." });
      }
    });
  };

  return (
    <>
      <section className={CARD}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Mért kulcsszavak</h2>
          <span className="text-sm tabular-nums text-zinc-500">{draft.length} / {MAX_KEYWORDS}</span>
        </div>
        {draft.length ? (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {draft.map((keyword) => (
              <KeywordRow key={keyword} keyword={keyword} measurement={measurements.get(keyword)} volume={volumeOf(keyword)} onRemove={remove} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">Nincs kulcsszó a listán.</p>
        )}
        <form onSubmit={addManual} className="flex flex-col gap-2 sm:flex-row">
          <input
            aria-label="Új kulcsszó"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder="Új kulcsszó"
            className={`${INPUT} flex-1`}
          />
          <button type="submit" disabled={full || !manual.trim()} className={SECONDARY}>Hozzáadás</button>
        </form>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={!changed || saving} className={PRIMARY}>
            {saving ? "Mentés…" : "Mentés"}
          </button>
          {changed && <span className="text-sm text-amber-800 dark:text-amber-300">Nem mentett változás</span>}
        </div>
        <Notice notice={listNotice} />
        <p className="text-xs text-zinc-500">A törölt kulcsszó mérése megmarad. Ha 80 napon belül visszakerül, a helyezését nem mérjük újra.</p>
      </section>

      <section className={CARD}>
        <div>
          <h2 className="text-lg font-semibold">Javaslatok a Google Ads-ből</h2>
          <p className="mt-1 text-sm text-zinc-500">
            Írd be a szolgáltatásokat vesszővel vagy soronként, legfeljebb 20-at. {siteUrl ? "Üres mezőnél a weboldal alapján kér javaslatot." : "Ennél az ügyfélnél nincs weboldalcím, ezért szó kell."}
          </p>
        </div>
        <textarea
          aria-label="Szolgáltatások"
          rows={3}
          value={seedText}
          onChange={(event) => setSeedText(event.target.value)}
          placeholder="reklámfilm készítés, céges videó"
          className={`${INPUT} w-full`}
        />
        <button type="button" onClick={ask} disabled={asking || (!hasSeeds && !siteUrl)} className={PRIMARY}>
          {asking ? "Javaslatok kérése…" : `Javaslatok kérése ${hasSeeds ? "ezekből" : "a weboldalból"} (kb. 0,09 USD)`}
        </button>
        <Notice notice={askNotice} />
        {suggestions && (
          <>
            <SuggestionSummary suggestions={suggestions} location={settings.location_label} />
            {suggestions.items.length ? (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {suggestions.items.map((item) => {
                  const checked = draft.includes(item.keyword);
                  return (
                    <li key={item.keyword}>
                      <label className={`flex items-center gap-3 py-2 text-sm ${!checked && full ? "opacity-50" : "cursor-pointer"}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && full}
                          onChange={() => (checked ? remove(item.keyword) : add(item.keyword))}
                          className="h-4 w-4 shrink-0"
                        />
                        <span className="min-w-0 flex-1 break-words">{item.keyword}</span>
                        <span className="shrink-0 text-xs tabular-nums text-zinc-600 dark:text-zinc-300">{nf.format(item.volume)} keresés/hó</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-zinc-500">Nem jött használható javaslat. Próbálj más szavakat.</p>
            )}
            {full && <p className="text-sm text-amber-800 dark:text-amber-300">A lista tele van, újat csak törlés után tudsz kipipálni.</p>}
          </>
        )}
      </section>
    </>
  );
}
