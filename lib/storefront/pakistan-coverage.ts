export interface CoverageCity {
  slug: string;
  name: string;
  mapRegionCode: string | null;
}

export interface CoverageRegion {
  code: string;
  name: string;
}

export function createCoverageIndex(cities: readonly CoverageCity[], regions: readonly CoverageRegion[]) {
  const regionsByCode = new Map(regions.map((region) => [region.code, region]));
  const cityByRegionCode = new Map<string, CoverageCity>();
  const unmatchedCities: CoverageCity[] = [];

  for (const city of cities) {
    if (!city.mapRegionCode || !regionsByCode.has(city.mapRegionCode)) {
      unmatchedCities.push(city);
      continue;
    }
    cityByRegionCode.set(city.mapRegionCode, city);
  }

  return { regionsByCode, cityByRegionCode, unmatchedCities };
}

export function coverageCityHref(slug: string) {
  return `/${encodeURIComponent(slug)}`;
}

export function cityForRegionCode(index: ReturnType<typeof createCoverageIndex>, code: string | number | undefined) {
  return code === undefined ? undefined : index.cityByRegionCode.get(String(code));
}

export function getCoverageRegionInfo(index: ReturnType<typeof createCoverageIndex>, code: string | number | undefined, regionName: string) {
  const city = cityForRegionCode(index, code);
  return { city, title: city?.name ?? regionName, status: city ? "Eats is available" : "Not available yet" };
}

export function getCoverageActivation(index: ReturnType<typeof createCoverageIndex>, code: string | number | undefined, pointerType: string) {
  const city = cityForRegionCode(index, code);
  if (!city) return { city: null, href: null };
  return { city, href: pointerType === "touch" ? null : coverageCityHref(city.slug) };
}

export function getAvailableCityLinks(cities: readonly CoverageCity[]) {
  return cities.map((city) => ({ slug: city.slug, name: city.name, href: coverageCityHref(city.slug) }));
}
