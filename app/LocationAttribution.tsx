export function LocationAttribution({ search = false }: { search?: boolean }) {
  const en = typeof document !== "undefined" && document.documentElement.lang.startsWith("en");
  return <div className="location-attribution">
    {search && <div>{en ? "Searching sends the search text to Open-Meteo. Enter a place only." : "Aradığınızda arama metni Open-Meteo’ya gider. Yalnızca yer adı girin."}</div>}
    <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>
    {" · "}<a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>
    {" · "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
    {" · "}{en ? "Filtered and formatted" : "Filtrelendi ve biçimlendirildi"}
  </div>;
}
