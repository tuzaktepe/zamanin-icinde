import { NATAL_OBJECT_REGISTRY, defaultNatalDisplaySettings, type NatalDisplaySettings, type NatalObjectCategory, type NatalObjectId } from "./registry.ts";

const GROUPS: Array<{ id: NatalObjectCategory; label: string }> = [
  { id: "basic", label: "Temel" },
  { id: "angles", label: "Açı / Noktalar" },
  { id: "points", label: "Ek Astrolojik Noktalar" },
  { id: "asteroids", label: "Asteroidler" },
  { id: "royal-stars", label: "Kraliyet Yıldızları" },
  { id: "fixed-stars", label: "Önemli Sabit Yıldızlar" },
];

export function NatalSettingsPanel({ settings, onChange }: { settings: NatalDisplaySettings; onChange: (settings: NatalDisplaySettings) => void }) {
  const setVisible = (id: NatalObjectId, visible: boolean) => onChange({ ...settings, visible: { ...settings.visible, [id]: visible } });
  return <section className="settings-card natal-settings" aria-labelledby="natal-settings-title">
    <div className="settings-section-head"><div><h3 id="natal-settings-title">Doğum Haritası</h3><p>Harita ve tablodaki görünür öğeler</p></div><button type="button" className="natal-reset" onClick={() => onChange(defaultNatalDisplaySettings())}>Varsayılana Dön</button></div>
    <label className="natal-setting-toggle"><span><strong>Açı çizgilerini göster</strong><small>Major aspects · merkezi orb profili</small></span><input type="checkbox" role="switch" checked={settings.showAspects} onChange={(event) => onChange({ ...settings, showAspects: event.target.checked })} /><i /></label>
    {GROUPS.map((group) => <div className="natal-setting-group" key={group.id}><h4>{group.label}</h4>{NATAL_OBJECT_REGISTRY.filter((entry) => entry.category === group.id).map((entry) => <label className={`natal-setting-toggle ${entry.calculable ? "" : "unsupported"}`} key={entry.id}><span><strong><b aria-hidden="true">{entry.glyph}</b>{entry.name}</strong><small>{entry.calculable ? entry.source : "Bu sürümde güvenilir hesap desteği yok"}</small></span><input type="checkbox" checked={settings.visible[entry.id]} disabled={!entry.calculable} onChange={(event) => setVisible(entry.id, event.target.checked)} /><i /></label>)}</div>)}
  </section>;
}
