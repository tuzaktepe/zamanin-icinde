import { Body } from "astronomy-engine";
import type { PlanetId, PlanetVisualStyle } from "./types.ts";

export type PlanetDefinition = {
  id: PlanetId;
  bodyId: Body;
  name: string;
  symbol: string;
  visualStyle: PlanetVisualStyle;
};

export const PLANET_DEFINITIONS: readonly PlanetDefinition[] = [
  { id: "sun", bodyId: Body.Sun, name: "Güneş", symbol: "☉", visualStyle: { color: "#ffd166", secondary: "#ff9f43", size: 15, orbitAu: 0, orbitOrder: 0 } },
  { id: "mercury", bodyId: Body.Mercury, name: "Merkür", symbol: "☿", visualStyle: { color: "#aab0b8", secondary: "#626b75", size: 4, orbitAu: 0.387, orbitOrder: 1 } },
  { id: "venus", bodyId: Body.Venus, name: "Venüs", symbol: "♀", visualStyle: { color: "#ead59a", secondary: "#b98645", size: 6, orbitAu: 0.723, orbitOrder: 2 } },
  { id: "earth", bodyId: Body.Earth, name: "Dünya", symbol: "⊕", visualStyle: { color: "#4da6df", secondary: "#52a96b", size: 7, orbitAu: 1, orbitOrder: 3 } },
  { id: "moon", bodyId: Body.Moon, name: "Ay", symbol: "☾", visualStyle: { color: "#d7d9dd", secondary: "#7b8189", size: 3, orbitAu: 1, orbitOrder: 3 } },
  { id: "mars", bodyId: Body.Mars, name: "Mars", symbol: "♂", visualStyle: { color: "#cf654b", secondary: "#743526", size: 5, orbitAu: 1.524, orbitOrder: 4 } },
  { id: "jupiter", bodyId: Body.Jupiter, name: "Jüpiter", symbol: "♃", visualStyle: { color: "#d7b08a", secondary: "#8f5e43", size: 10, orbitAu: 5.203, orbitOrder: 5 } },
  { id: "saturn", bodyId: Body.Saturn, name: "Satürn", symbol: "♄", visualStyle: { color: "#d8c58d", secondary: "#8f7b50", size: 9, orbitAu: 9.537, orbitOrder: 6 } },
  { id: "uranus", bodyId: Body.Uranus, name: "Uranüs", symbol: "♅", visualStyle: { color: "#85d8df", secondary: "#477f91", size: 7, orbitAu: 19.191, orbitOrder: 7 } },
  { id: "neptune", bodyId: Body.Neptune, name: "Neptün", symbol: "♆", visualStyle: { color: "#477bd4", secondary: "#273f83", size: 7, orbitAu: 30.069, orbitOrder: 8 } },
  { id: "pluto", bodyId: Body.Pluto, name: "Plüton", symbol: "♇", visualStyle: { color: "#b9a693", secondary: "#6e5b50", size: 3, orbitAu: 39.482, orbitOrder: 9 } },
] as const;

export const PLANET_BY_ID = Object.fromEntries(PLANET_DEFINITIONS.map((planet) => [planet.id, planet])) as Record<PlanetId, PlanetDefinition>;

export const ZODIAC_SYMBOLS = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"] as const;
export const ZODIAC_NAMES = ["Koç", "Boğa", "İkizler", "Yengeç", "Aslan", "Başak", "Terazi", "Akrep", "Yay", "Oğlak", "Kova", "Balık"] as const;
