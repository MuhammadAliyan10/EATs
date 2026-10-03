import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { cityForRegionCode, coverageCityHref, createCoverageIndex, getAvailableCityLinks, getCoverageActivation, getCoverageRegionInfo, type CoverageCity, type CoverageRegion } from "../lib/storefront/pakistan-coverage";

const regionRows: unknown = JSON.parse(readFileSync(new URL("../data/pakistan-tehsil-regions.json", import.meta.url), "utf8"));
function isCoverageRegion(value: unknown): value is CoverageRegion {
  return typeof value === "object" && value !== null && "code" in value && typeof value.code === "string" && "name" in value && typeof value.name === "string";
}
const regions: CoverageRegion[] = Array.isArray(regionRows) ? regionRows.filter(isCoverageRegion) : [];
const sargodhaCode = "9618217B25240134101987";
const sillanwaliCode = "9618217B39999757497454";
const otherCode = regions.find((region) => region.code !== sargodhaCode && region.code !== sillanwaliCode)?.code ?? "non-covered-region";
const topoJson: unknown = JSON.parse(readFileSync(new URL("../public/data/pakistan-tehsils.topo.json", import.meta.url), "utf8"));

function hasNamedTehsil(code: string, expectedName: string) {
  if (typeof topoJson !== "object" || topoJson === null || !("objects" in topoJson) || typeof topoJson.objects !== "object" || topoJson.objects === null || !("PAKADM3gbOpen" in topoJson.objects)) return false;
  const collection = topoJson.objects.PAKADM3gbOpen;
  if (typeof collection !== "object" || collection === null || !("geometries" in collection) || !Array.isArray(collection.geometries)) return false;
  return collection.geometries.some((geometry: unknown) => typeof geometry === "object" && geometry !== null && "properties" in geometry && typeof geometry.properties === "object" && geometry.properties !== null && "id" in geometry.properties && geometry.properties.id === code && "name" in geometry.properties && geometry.properties.name === expectedName && "type" in geometry && (geometry.type === "Polygon" || geometry.type === "MultiPolygon"));
}

const city = (slug: string, name: string, mapRegionCode: string | null): CoverageCity => ({ slug, name, mapRegionCode });

test("no active cities yields no highlighted regions", () => {
  const index = createCoverageIndex([], regions);
  assert.equal(index.cityByRegionCode.size, 0);
  assert.equal(index.unmatchedCities.length, 0);
});

test("Sargodha and Sillanwali map independently to their exact tehsils", () => {
  const index = createCoverageIndex([
    city("sargodha", "Sargodha", sargodhaCode),
    city("sillanwali", "Sillanwali", sillanwaliCode),
  ], regions);
  assert.equal(cityForRegionCode(index, sargodhaCode)?.slug, "sargodha");
  assert.equal(cityForRegionCode(index, sillanwaliCode)?.slug, "sillanwali");
  assert.equal(cityForRegionCode(index, otherCode), undefined);
});

test("Sargodha active alone highlights only its real ADM3 tehsil", () => {
  assert.equal(hasNamedTehsil(sargodhaCode, "SARGODHA"), true);
  const index = createCoverageIndex([city("sargodha", "Sargodha", sargodhaCode)], regions);
  assert.equal(cityForRegionCode(index, sargodhaCode)?.slug, "sargodha");
  assert.equal(cityForRegionCode(index, sillanwaliCode), undefined);
});

test("Sillanwali active alone highlights only its real ADM3 tehsil", () => {
  assert.equal(hasNamedTehsil(sillanwaliCode, "SILLANWALI"), true);
  const index = createCoverageIndex([city("sillanwali", "Sillanwali", sillanwaliCode)], regions);
  assert.equal(cityForRegionCode(index, sillanwaliCode)?.slug, "sillanwali");
  assert.equal(cityForRegionCode(index, sargodhaCode), undefined);
});

test("active city with no map assignment remains discoverable and does not highlight anything", () => {
  const index = createCoverageIndex([city("new-city", "New City", null)], regions);
  assert.equal(index.unmatchedCities[0]?.slug, "new-city");
  assert.equal(index.cityByRegionCode.size, 0);
});

test("unknown boundary code is not treated as coverage", () => {
  const index = createCoverageIndex([city("bad", "Bad assignment", "not-a-real-region")], regions);
  assert.equal(index.unmatchedCities.length, 1);
  assert.equal(cityForRegionCode(index, "not-a-real-region"), undefined);
});

test("newly mapped active city links from the exact boundary id", () => {
  const index = createCoverageIndex([city("new-city", "New City", otherCode)], regions);
  const mapped = cityForRegionCode(index, otherCode);
  assert.equal(mapped?.name, "New City");
  assert.equal(mapped ? coverageCityHref(mapped.slug) : null, "/new-city");
});

test("city URLs encode unusual legacy slugs safely", () => {
  assert.equal(coverageCityHref("old city"), "/old%20city");
});

test("inactive tehsil tooltip shows geography without claiming Eats availability", () => {
  const index = createCoverageIndex([city("sillanwali", "Sillanwali", sillanwaliCode)], regions);
  assert.deepEqual(getCoverageRegionInfo(index, otherCode, "Other Tehsil"), {
    city: undefined,
    title: "Other Tehsil",
    status: "Not available yet",
  });
});

test("active tehsil tooltip uses the configured Eats city label", () => {
  const index = createCoverageIndex([city("sillanwali", "Sillanwali", sillanwaliCode)], regions);
  const info = getCoverageRegionInfo(index, sillanwaliCode, "SILLANWALI");
  assert.equal(info.title, "Sillanwali");
  assert.equal(info.status, "Eats is available");
});

test("active desktop map activation navigates to the city's marketplace", () => {
  const index = createCoverageIndex([city("sargodha", "Sargodha", sargodhaCode)], regions);
  assert.equal(getCoverageActivation(index, sargodhaCode, "mouse").href, "/sargodha");
});

test("mobile map tap selects an active city without immediately navigating", () => {
  const index = createCoverageIndex([city("sillanwali", "Sillanwali", sillanwaliCode)], regions);
  const result = getCoverageActivation(index, sillanwaliCode, "touch");
  assert.equal(result.city?.name, "Sillanwali");
  assert.equal(result.href, null);
});

test("map failure fallback preserves every active city as a real link", () => {
  const cities = [city("sillanwali", "Sillanwali", sillanwaliCode), city("sargodha", "Sargodha", sargodhaCode)];
  assert.deepEqual(getAvailableCityLinks(cities), [
    { slug: "sillanwali", name: "Sillanwali", href: "/sillanwali" },
    { slug: "sargodha", name: "Sargodha", href: "/sargodha" },
  ]);
});

test("long configured city names are preserved in tooltip data", () => {
  const name = "A City Name That Is Longer Than Typical Labels";
  const index = createCoverageIndex([city("long-city", name, otherCode)], regions);
  assert.equal(getCoverageRegionInfo(index, otherCode, "Other").title, name);
});

test("publicly active city stays highlighted while it has zero restaurants", () => {
  const noRestaurants = { ...city("new-city", "New City", otherCode), restaurantCount: 0 };
  const index = createCoverageIndex([noRestaurants], regions);
  assert.equal(cityForRegionCode(index, otherCode)?.slug, "new-city");
});

test("many active cities can map to their unique boundary codes", () => {
  const manyRegions = Array.from({ length: 50 }, (_, index) => ({ code: `region-${index}`, name: `Region ${index}` }));
  const manyCities = manyRegions.map((region, index) => city(`city-${index}`, `City ${index}`, region.code));
  const index = createCoverageIndex(manyCities, manyRegions);
  assert.equal(index.cityByRegionCode.size, 50);
  assert.equal(index.unmatchedCities.length, 0);
});
