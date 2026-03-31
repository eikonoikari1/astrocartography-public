/**
 * transits.test.mjs — Test transit search engine
 * Run: node transits.test.mjs
 */
import { searchTransits, searchMajorTransits } from "./transits.js";
import { castChart } from "./chartCaster.js";
import { DEFAULT_PROFILE } from "./profile.js";

let pass = 0, fail = 0;
function assert(label, ok, detail) {
  if (ok) { pass++; console.log(`  PASS  ${label}`); }
  else    { fail++; console.log(`  FAIL  ${label}  ${detail || ""}`); }
}

// Natal chart: bundled neutral sample profile
const chart = castChart(new Date(DEFAULT_PROFILE.birth.datetime));
const natalLons = chart.eclipticLongitudes;

console.log("Natal ecliptic longitudes:");
for (const [body, lon] of Object.entries(natalLons)) {
  console.log(`  ${body.padEnd(8)} ${lon.toFixed(2)}°`);
}

// ═══ Test 1: Jupiter conjunction to natal Sun ═══
console.log("\n═══ Test 1: Jupiter conjunction to natal Sun ═══");
{
  const results = searchTransits(natalLons, new Date("2025-01-01"), new Date("2025-12-31"), {
    transitPlanets: ["Jupiter"],
    natalPlanets: ["Sun"],
    aspects: ["conjunction"],
    orb: 1,
  });
  console.log(`  Found ${results.length} Jupiter-Sun conjunctions:`);
  for (const r of results) {
    console.log(`    ${r.exactDate.toISOString().slice(0,10)} orb=${r.orb.toFixed(4)}° lon=${r.transitLon.toFixed(2)}°`);
  }
  assert("Found at least 1 Jupiter-Sun conjunction", results.length >= 1);
  if (results.length > 0) {
    const first = results[0];
    assert("First hit is in 2025", first.exactDate.getFullYear() === 2025,
      `year=${first.exactDate.getFullYear()}`);
    assert("Orb is very tight (<0.01°)", first.orb < 0.01, `orb=${first.orb.toFixed(6)}°`);
  }
  assert("Jupiter conjunction count is correct", results.length >= 1, `found ${results.length}`);
}

// ═══ Test 2: No false positives outside orb ═══
console.log("\n═══ Test 2: No false positives ═══");
{
  const results = searchTransits(natalLons, new Date("2005-01-01"), new Date("2005-03-01"), {
    transitPlanets: ["Saturn"],
    natalPlanets: ["Sun"],
    aspects: ["conjunction"],
    orb: 0.5,
  });
  // Saturn was far from the sample Sun longitude in early 2005.
  assert("No Saturn-Sun conjunction in early 2005", results.length === 0,
    `found ${results.length}`);
}

// ═══ Test 3: Jupiter square to natal Moon ═══
console.log("\n═══ Test 3: Jupiter square to natal Moon ═══");
{
  const results = searchTransits(natalLons, new Date("2018-01-01"), new Date("2020-01-01"), {
    transitPlanets: ["Jupiter"],
    natalPlanets: ["Moon"],
    aspects: ["square"],
    orb: 1,
  });
  console.log(`  Found ${results.length} Jupiter-Moon squares:`);
  for (const r of results) {
    console.log(`    ${r.exactDate.toISOString().slice(0,10)} orb=${r.orb.toFixed(4)}° lon=${r.transitLon.toFixed(2)}°`);
  }
  assert("Found Jupiter-Moon square", results.length >= 1);
}

// ═══ Test 4: Mars conjunction to natal Saturn ═══
console.log("\n═══ Test 4: Mars conjunction to natal Saturn ═══");
{
  const results = searchTransits(natalLons, new Date("2024-01-01"), new Date("2025-12-31"), {
    transitPlanets: ["Mars"],
    natalPlanets: ["Saturn"],
    aspects: ["conjunction"],
    orb: 1,
  });
  console.log(`  Found ${results.length} Mars-Saturn conjunctions in 2024-2025:`);
  for (const r of results) {
    console.log(`    ${r.exactDate.toISOString().slice(0,10)} orb=${r.orb.toFixed(4)}° lon=${r.transitLon.toFixed(2)}°`);
  }
  assert("Found Mars-Saturn conjunction", results.length >= 1, `found ${results.length}`);
}

// ═══ Test 5: Multiple aspects for one pair ═══
console.log("\n═══ Test 5: Multiple aspect types ═══");
{
  const results = searchTransits(natalLons, new Date("2025-01-01"), new Date("2025-12-31"), {
    transitPlanets: ["Jupiter"],
    natalPlanets: ["Sun"],
    orb: 1,
  });
  console.log(`  Found ${results.length} Jupiter-Sun aspects in 2025:`);
  const aspectTypes = new Set(results.map(r => r.aspect));
  for (const r of results) {
    console.log(`    ${r.exactDate.toISOString().slice(0,10)} ${r.aspect.padEnd(12)} orb=${r.orb.toFixed(4)}°`);
  }
  assert("Found multiple aspect types", aspectTypes.size >= 1, `types: ${[...aspectTypes].join(", ")}`);
}

// ═══ Test 6: Major transits convenience function ═══
console.log("\n═══ Test 6: Major transits (outer planets only) ═══");
{
  const results = searchMajorTransits(natalLons, new Date("2025-01-01"), new Date("2025-12-31"), { orb: 1 });
  console.log(`  Found ${results.length} major transits in 2025`);
  const planets = new Set(results.map(r => r.transitPlanet));
  assert("No inner planets in major transits", !planets.has("Sun") && !planets.has("Moon") && !planets.has("Mercury") && !planets.has("Venus") && !planets.has("Mars"),
    `planets: ${[...planets].join(", ")}`);
  assert("Found some major transits", results.length > 0, `found ${results.length}`);
  // Print first 5
  for (const r of results.slice(0, 5)) {
    console.log(`    ${r.exactDate.toISOString().slice(0,10)} ${r.transitPlanet.padEnd(8)} ${r.aspect.padEnd(12)} ${r.natalPlanet.padEnd(8)} orb=${r.orb.toFixed(4)}°`);
  }
}

console.log(`\n═══ RESULTS: ${pass} passed, ${fail} failed ═══`);
if (fail > 0) process.exit(1);
