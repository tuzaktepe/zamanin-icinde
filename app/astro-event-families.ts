import type { AstroEvent, AstroEventState } from "./astro.ts";

export type AstroOccurrence = { event: AstroEvent; state: AstroEventState; target: Date };
export type AstroEventFamily = { id: string; name: string; occurrences: AstroOccurrence[] };

const BODY_NAMES: Record<string, string> = { Sun: "Güneş", Moon: "Ay", Mercury: "Merkür", Venus: "Venüs", Mars: "Mars", Jupiter: "Jüpiter", Saturn: "Satürn", Uranus: "Uranüs", Neptune: "Neptün", Pluto: "Plüton" };

export function groupAstroEventFamilies(occurrences: readonly AstroOccurrence[]): AstroEventFamily[] {
  const families = new Map<string, AstroEventFamily>();
  for (const occurrence of occurrences) {
    const { category, bodyId } = occurrence.event;
    // Retro intervals and completed/direct transitions share one body's family.
    // Phase and season categories are already natural families in the event model.
    const id = `${category}:${bodyId ?? "all"}`;
    const body = bodyId ? BODY_NAMES[bodyId] ?? bodyId : "Gezegen";
    const name = category === "ingress" ? `${body} burç değişimleri`
      : category === "retro" ? `${body} retro / direkt hareketleri`
        : category === "moon" ? "Ay fazları" : category === "season" ? "Ekinoks ve gündönümü" : "Tutulmalar";
    const family = families.get(id) ?? { id, name, occurrences: [] };
    family.occurrences.push(occurrence);
    families.set(id, family);
  }
  return [...families.values()].map((family) => ({ ...family, occurrences: [...family.occurrences].sort((a, b) => a.event.date.getTime() - b.event.date.getTime() || a.event.id.localeCompare(b.event.id)) }))
    .sort((a, b) => {
      // Independent of the card's local pagination state. Past-only families follow upcoming/active ones.
      const first = a.occurrences[initialFamilyOccurrence(a)], second = b.occurrences[initialFamilyOccurrence(b)];
      return Number(first.state === "completed") - Number(second.state === "completed")
        || +first.target - +second.target || a.id.localeCompare(b.id);
    });
}

export function initialFamilyOccurrence(family: AstroEventFamily) {
  const upcoming = family.occurrences.findIndex((item) => item.state === "upcoming");
  if (upcoming >= 0) return upcoming;
  const active = family.occurrences.findIndex((item) => item.state === "active");
  return active >= 0 ? active : Math.max(0, family.occurrences.length - 1);
}

export function stepFamilyOccurrence(index: number, direction: -1 | 1, count: number) {
  return Math.max(0, Math.min(count - 1, index + direction));
}
