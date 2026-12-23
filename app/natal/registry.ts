export type NatalObjectCategory = "basic" | "angles" | "points" | "asteroids" | "royal-stars" | "fixed-stars";

export type NatalObjectId =
  | "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune" | "pluto"
  | "ascendant" | "midheaven" | "north-node" | "south-node" | "lilith" | "chiron"
  | "ceres" | "pallas" | "juno" | "vesta"
  | "aldebaran" | "regulus" | "antares" | "fomalhaut"
  | "spica" | "algol" | "sirius" | "vega" | "arcturus";

export type NatalObjectDefinition = {
  id: NatalObjectId;
  name: string;
  glyph: string;
  category: NatalObjectCategory;
  calculable: boolean;
  defaultVisible: boolean;
  canShowInWheel: boolean;
  canShowInTable: boolean;
  source: string;
};

const object = (
  id: NatalObjectId,
  name: string,
  glyph: string,
  category: NatalObjectCategory,
  options: Partial<Pick<NatalObjectDefinition, "calculable" | "defaultVisible" | "canShowInWheel" | "canShowInTable" | "source">> = {},
): NatalObjectDefinition => ({
  id, name, glyph, category,
  calculable: options.calculable ?? true,
  defaultVisible: options.defaultVisible ?? false,
  canShowInWheel: options.canShowInWheel ?? true,
  canShowInTable: options.canShowInTable ?? true,
  source: options.source ?? "Swiss Ephemeris / Moshier",
});

export const NATAL_OBJECT_REGISTRY: readonly NatalObjectDefinition[] = [
  object("sun", "Güneş", "☉", "basic", { defaultVisible: true }),
  object("moon", "Ay", "☽", "basic", { defaultVisible: true }),
  object("mercury", "Merkür", "☿", "basic", { defaultVisible: true }),
  object("venus", "Venüs", "♀", "basic", { defaultVisible: true }),
  object("mars", "Mars", "♂", "basic", { defaultVisible: true }),
  object("jupiter", "Jüpiter", "♃", "basic", { defaultVisible: true }),
  object("saturn", "Satürn", "♄", "basic", { defaultVisible: true }),
  object("uranus", "Uranüs", "♅", "basic", { defaultVisible: true }),
  object("neptune", "Neptün", "♆", "basic", { defaultVisible: true }),
  object("pluto", "Plüton", "♇", "basic", { defaultVisible: true }),
  object("ascendant", "ASC", "ASC", "angles", { defaultVisible: true, canShowInTable: false, source: "Swiss Ephemeris Placidus houses" }),
  object("midheaven", "MC", "MC", "angles", { defaultVisible: true, canShowInTable: false, source: "Swiss Ephemeris Placidus houses" }),
  object("north-node", "Kuzey Ay Düğümü", "☊", "angles", { source: "Swiss Ephemeris True Node" }),
  object("south-node", "Güney Ay Düğümü", "☋", "angles", { source: "True Node karşıt noktası" }),
  // “Lilith” burada belirsiz bir tahmin değil, Swiss Ephemeris Mean Lunar Apogee (SE_MEAN_APOG) noktasıdır.
  object("lilith", "Lilith (Ortalama)", "⚸", "points", { source: "Swiss Ephemeris Mean Lunar Apogee" }),
  object("chiron", "Chiron", "⚷", "points", { calculable: false, source: "Ephemeris dosyası gerekli" }),
  object("ceres", "Ceres", "⚳", "asteroids", { calculable: false, source: "Asteroid ephemeris dosyası gerekli" }),
  object("pallas", "Pallas", "⚴", "asteroids", { calculable: false, source: "Asteroid ephemeris dosyası gerekli" }),
  object("juno", "Juno", "⚵", "asteroids", { calculable: false, source: "Asteroid ephemeris dosyası gerekli" }),
  object("vesta", "Vesta", "⚶", "asteroids", { calculable: false, source: "Asteroid ephemeris dosyası gerekli" }),
  ...(["aldebaran", "regulus", "antares", "fomalhaut"] as const).map((id) => object(id, ({ aldebaran: "Aldebaran", regulus: "Regulus", antares: "Antares", fomalhaut: "Fomalhaut" })[id], "✦", "royal-stars", { calculable: false, source: "Fixed-star API mevcut değil" })),
  ...(["spica", "algol", "sirius", "vega", "arcturus"] as const).map((id) => object(id, ({ spica: "Spica", algol: "Algol", sirius: "Sirius", vega: "Vega", arcturus: "Arcturus" })[id], "·", "fixed-stars", { calculable: false, source: "Fixed-star API mevcut değil" })),
] as const;

export type NatalDisplaySettings = {
  visible: Record<NatalObjectId, boolean>;
  showAspects: boolean;
};

export function defaultNatalDisplaySettings(): NatalDisplaySettings {
  return {
    visible: Object.fromEntries(NATAL_OBJECT_REGISTRY.map((entry) => [entry.id, entry.calculable && entry.defaultVisible])) as Record<NatalObjectId, boolean>,
    showAspects: true,
  };
}

export function normalizeNatalDisplaySettings(value: unknown): NatalDisplaySettings {
  const defaults = defaultNatalDisplaySettings();
  const source = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const visibleSource = source.visible && typeof source.visible === "object" ? source.visible as Record<string, unknown> : {};
  return {
    visible: Object.fromEntries(NATAL_OBJECT_REGISTRY.map((entry) => [
      entry.id,
      entry.calculable && (typeof visibleSource[entry.id] === "boolean" ? visibleSource[entry.id] : defaults.visible[entry.id]),
    ])) as Record<NatalObjectId, boolean>,
    showAspects: typeof source.showAspects === "boolean" ? source.showAspects : true,
  };
}

export function registryObject(id: NatalObjectId) {
  return NATAL_OBJECT_REGISTRY.find((entry) => entry.id === id);
}

export function visibleNatalObjects<T extends { id: string }>(objects: readonly T[], settings: NatalDisplaySettings) {
  return objects.filter((entry) => settings.visible[entry.id as NatalObjectId] === true);
}
