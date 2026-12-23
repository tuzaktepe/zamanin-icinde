/** UI-only wording; event identity, timestamps and calculation data stay untouched. */
export function naturalAstroTitle(title: string) {
  return title.replace(/Burcuna Geçiyor/g, "burcuna geçiyor").replace(/Burcunda/g, "burcunda").replace(/Retrosu/g, "retrosu").replace(/Direkt Harekete/g, "direkt harekete");
}

export function astroEventHeading(title: string, position?: string, ingress = false) {
  const detail = ingress ? position?.replace(/^.*?\s+(?=\d+°)/, "") : position;
  return `${naturalAstroTitle(title)}${detail ? ` · ${detail}` : ""}`;
}
