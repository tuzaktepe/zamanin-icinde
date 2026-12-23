"use client";

import { LocationAttribution } from "../LocationAttribution";

import { useEffect, useRef, useState } from "react";
import { searchLocations, type LocationSearchResult } from "../location-search.ts";
import type { ObserverLocation } from "./observer-location.ts";

export function SkyLocationSettings({ value, onChange }: { value?: ObserverLocation; onChange: (value?: ObserverLocation) => void }) {
  const [query, setQuery] = useState(value?.displayName ?? "");
  const [results, setResults] = useState<LocationSearchResult[]>([]);
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function search() {
    if (query.trim().length < 2) { setStatus("Aramak için en az iki karakter girin."); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSearching(true); setStatus(""); setResults([]);
    try {
      const found = await searchLocations(query, fetch, { signal: controller.signal });
      if (abortRef.current !== controller) return;
      setResults(found);
      if (!found.length) setStatus("Yer bulunamadı.");
    } catch (reason) {
      if (abortRef.current === controller) setStatus(reason instanceof Error ? reason.message : "Yer aranamadı.");
    } finally {
      if (abortRef.current === controller) { abortRef.current = null; setSearching(false); }
    }
  }

  function select(result: LocationSearchResult) {
    if (!result.timezone) { setStatus("Bu yer için saat dilimi çözülemedi."); return; }
    const displayName = [result.name, result.region, result.country].filter(Boolean).join(", ");
    onChange({ name: result.name, displayName, latitude: result.latitude, longitude: result.longitude, timezone: result.timezone });
    setQuery(displayName); setResults([]); setStatus("");
  }

  return <section className="settings-card sky-location-settings" aria-labelledby="sky-location-title">
    <div className="settings-section-head"><div><h3 id="sky-location-title">Gökyüzü Konumu</h3><p>Yükselen, Samanyolu ve görsel olaylar için manuel konum. GPS kullanılmaz.</p></div></div>
    <LocationAttribution search />
    <div className="sky-location-search"><input value={query} onChange={(event) => { abortRef.current?.abort(); abortRef.current = null; setSearching(false); setQuery(event.target.value); setResults([]); setStatus(""); }} placeholder="Örn. Silivri, İstanbul" aria-label="Gökyüzü konumu" /><button type="button" onClick={() => void search()} disabled={searching || query.trim().length < 2}>{searching ? "Aranıyor…" : "Ara"}</button></div>
    {value && <div className="sky-location-selected"><span><strong>{value.displayName}</strong><small>{value.timezone}</small></span><button type="button" onClick={() => { onChange(undefined); setQuery(""); }}>Kaldır</button></div>}
    {status && <p className="form-error">{status}</p>}
    {results.length > 0 && <div className="birth-place-results" role="listbox" aria-label="Gökyüzü konumu sonuçları">{results.map((result) => <button type="button" role="option" aria-selected="false" key={result.geonameId} onClick={() => select(result)}><strong>{result.name}</strong><small>{[result.region, result.country].filter(Boolean).join(", ")} · {result.timezone ?? "Saat dilimi yok"}</small></button>)}</div>}
  </section>;
}

