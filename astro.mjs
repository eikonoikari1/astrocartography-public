#!/usr/bin/env node
/**
 * astro.mjs — CLI for the astrocartography engine
 *
 * Usage:  node astro.mjs <command> [options as JSON]
 *
 * Commands:
 *   chart          Cast a chart for a datetime
 *   lines          Compute astrocartography lines for a datetime
 *   score          Score a location against natal data
 *   score-cities   Score multiple cities against natal data
 *   natal-strength Compute planet strengths from natal data
 *   transits       Find transits to natal positions in a date range
 *   horary         Cast a horary chart
 *   progressions   Compute secondary progressions
 *   solar-return   Compute a solar return chart
 *   zodiacal-releasing  Compute ZR periods from Lot of Fortune
 *   houses         Compute house cusps for a location/time
 *
 * All output is JSON to stdout. Pass options as a JSON string argument.
 */

import { readFile } from "node:fs/promises";
import { castChart, toDeg } from "./chartCaster.js";
import { CATEGORY_META, computePlanetStrength, resolveCategoryKey, scoreWithNatalContext } from "./natalScoring.js";
import { computeHouses } from "./houses.js";
import { analyzeHorary } from "./horary.js";
import { searchTransits, searchMajorTransits } from "./transits.js";
import { progressionTimeline } from "./progressions.js";
import { solarReturnChart } from "./solarReturn.js";
import { lotOfFortune, isDayChart as zrIsDayChart, generatePeriods, lonToSign } from "./zodiacalReleasing.js";
import { computeLines, summarizeLines } from "./lines.js";
import {
  isFiniteNumber,
  isPlainObject,
  parseIsoDate,
  resolveDateInput,
  validateCityList,
  validateNatalData,
  validateProfile,
} from "./profile.js";

const cmd = process.argv[2];
const rawOpts = process.argv[3];

function parseOpts() {
  if (!rawOpts) return {};
  try {
    const parsed = JSON.parse(rawOpts);
    if (!isPlainObject(parsed)) die("Options JSON must be an object");
    return parsed;
  }
  catch { die(`Invalid JSON options: ${rawOpts}`); }
}

function die(msg) {
  console.error(JSON.stringify({ error: msg }));
  process.exit(1);
}

function out(data) {
  console.log(JSON.stringify(data, null, 2));
}

function requireFiniteNumber(name, value, { min, max, integer = false } = {}) {
  if (!isFiniteNumber(value)) die(`${name} must be a finite number`);
  if (integer && !Number.isInteger(value)) die(`${name} must be an integer`);
  if (min != null && value < min) die(`${name} must be >= ${min}`);
  if (max != null && value > max) die(`${name} must be <= ${max}`);
  return value;
}

function validateLatitude(name, value) {
  return requireFiniteNumber(name, value, { min: -90, max: 90 });
}

function validateLongitude(name, value) {
  return requireFiniteNumber(name, value, { min: -180, max: 180 });
}

function validateBoolean(name, value) {
  if (value == null) return undefined;
  if (typeof value !== "boolean") die(`${name} must be a boolean`);
  return value;
}

function validateLongitudesRecord(name, value) {
  if (!isPlainObject(value)) die(`${name} must be an object`);
  for (const [key, number] of Object.entries(value)) {
    if (!isFiniteNumber(number)) die(`${name}.${key} must be a finite number`);
  }
  return value;
}

function buildPlanetStrengths(natal) {
  const strengths = {};
  for (const planet of Object.keys(natal.planets)) {
    strengths[planet] = computePlanetStrength(planet, natal);
  }
  return strengths;
}

function cleanPlanetStrengths(planetStrengths) {
  const cleaned = {};
  for (const [planet, strength] of Object.entries(planetStrengths)) {
    cleaned[planet] = {
      intensity: strength.intensity,
      harmony: strength.harmony,
      growth: strength.growth,
    };
  }
  return cleaned;
}

async function resolveProfileInput(opts) {
  if (opts.profile != null && opts.profilePath != null) {
    die("Provide either profile or profilePath, not both");
  }

  if (opts.profilePath != null) {
    if (typeof opts.profilePath !== "string" || opts.profilePath.trim().length === 0) {
      die("profilePath must be a non-empty string");
    }

    let rawText;
    try {
      rawText = await readFile(opts.profilePath, "utf8");
    } catch (error) {
      die(`Unable to read profilePath: ${error.message}`);
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      die(`profilePath must point to valid JSON: ${error.message}`);
    }

    return validateProfile(parsed, "profile");
  }

  if (opts.profile != null) {
    if (!isPlainObject(opts.profile)) die("profile must be an object");
    return validateProfile(opts.profile, "profile");
  }

  return null;
}

function buildProfileBirthInput(profile) {
  if (!profile?.birth) return null;
  return {
    date: profile.birth.date,
    time: profile.birth.time,
    timezone: profile.birth.timezone,
    lat: profile.birth.lat,
    lon: profile.birth.lon,
    confidence: profile.birth.confidence,
    placeName: profile.birth.placeName,
    allowTimezoneOverride: true,
  };
}

function resolveCommandDate(opts, profile, {
  isoKey = "datetime",
  localKey = "birth",
  fallbackIso,
} = {}) {
  if (opts?.[isoKey] != null || opts?.[localKey] != null) {
    return resolveDateInput(opts, { isoKey, localKey });
  }

  const profileBirth = buildProfileBirthInput(profile);
  if (profileBirth) {
    return resolveDateInput({ [localKey]: profileBirth }, { isoKey, localKey });
  }

  if (fallbackIso != null) {
    return resolveDateInput({}, { isoKey, localKey, fallbackIso });
  }

  die(`Provide ${isoKey}, ${localKey}, profile, or profilePath`);
}

function resolveNatalInput(opts, profile) {
  const natal = opts.natal ?? profile?.natal;
  if (natal == null) {
    die("Provide natal, profile.natal, or profilePath pointing to a stored profile with natal data");
  }
  return validateNatalData(natal);
}

function resolveCoordinates(opts, profile, {
  defaultLat,
  defaultLon,
  context = "lat/lon",
} = {}) {
  if (opts.lat != null || opts.lon != null) {
    const lat = validateLatitude("lat", opts.lat);
    const lon = validateLongitude("lon", opts.lon);
    return { lat, lon };
  }

  if (profile?.birth?.lat != null && profile?.birth?.lon != null) {
    return {
      lat: validateLatitude("profile.birth.lat", profile.birth.lat),
      lon: validateLongitude("profile.birth.lon", profile.birth.lon),
    };
  }

  if (defaultLat != null && defaultLon != null) {
    return { lat: defaultLat, lon: defaultLon };
  }

  die(`Provide ${context} directly or through profile/profilePath`);
}

function resolveScoreCategory(value) {
  if (value == null) return "Love & Romance";
  const category = resolveCategoryKey(value);
  if (!category) {
    die(
      `category must be one of: ${CATEGORY_META.map(meta => `"${meta.key}" or "${meta.label}"`).join(", ")}`
    );
  }
  return category;
}

// ── Commands ────────────────────────────────────────────────────────────────

async function main() {
  if (!cmd) die("Usage: node astro.mjs <command> [options-json]\nCommands: chart, lines, score, score-cities, natal-strength, transits, horary, progressions, solar-return, zodiacal-releasing, houses");

  const opts = parseOpts();
  const profile = await resolveProfileInput(opts);

  switch (cmd) {
    case "chart": {
      const dt = resolveCommandDate(opts, profile, { isoKey: "datetime", localKey: "birth" });
      const chart = castChart(dt);
      // Convert positions to degrees for readability
      const positions = {};
      for (const [name, { ra, dec }] of Object.entries(chart.positions)) {
        positions[name] = { ra_deg: toDeg(ra), dec_deg: toDeg(dec) };
      }
      out({
        datetime: dt.toISOString(),
        positions,
        eclipticLongitudes: chart.eclipticLongitudes,
        gmst_deg: toDeg(chart.gmst),
        obliquity_deg: toDeg(chart.obliquity),
      });
      break;
    }

    case "lines": {
      const dt = resolveCommandDate(opts, profile, { isoKey: "datetime", localKey: "birth" });
      const { lines, eclipticLongitudes } = computeLines(dt);
      const summary = summarizeLines(lines);
      out({ datetime: dt.toISOString(), eclipticLongitudes, lines: summary, lineCount: lines.length });
      break;
    }

    case "score": {
      const dt = resolveCommandDate(opts, profile, { isoKey: "datetime", localKey: "birth" });
      const lat = validateLatitude("lat", opts.lat);
      const lon = validateLongitude("lon", opts.lon);
      const natal = resolveNatalInput(opts, profile);
      const { lines } = computeLines(dt);
      const planetStrengths = buildPlanetStrengths(natal);
      const result = scoreWithNatalContext(lat, lon, lines, natal, planetStrengths);
      out({ lat, lon, natalScores: result.scores, dominantLines: result.dominantLines, planetStrengths: cleanPlanetStrengths(planetStrengths) });
      break;
    }

    case "score-cities": {
      const dt = resolveCommandDate(opts, profile, { isoKey: "datetime", localKey: "birth" });
      const natal = resolveNatalInput(opts, profile);
      const cities = validateCityList(opts.cities);
      const category = resolveScoreCategory(opts.category);
      const { lines } = computeLines(dt);
      const planetStrengths = buildPlanetStrengths(natal);
      const results = cities.map(c => {
        const s = scoreWithNatalContext(c.lat, c.lon, lines, natal, planetStrengths);
        return { name: c.name, lat: c.lat, lon: c.lon, natalScores: s.scores, dominantLines: s.dominantLines };
      });
      results.sort((a, b) => (b.natalScores[category]?.blended || 0) - (a.natalScores[category]?.blended || 0));
      out({ category, cities: results });
      break;
    }

    case "natal-strength": {
      const natal = resolveNatalInput(opts, profile);
      out(cleanPlanetStrengths(buildPlanetStrengths(natal)));
      break;
    }

    case "transits": {
      const natalLons = validateLongitudesRecord("natalLongitudes", opts.natalLongitudes);
      const start = opts.start ? parseIsoDate(opts.start, "start", { allowDateOnly: true }) : new Date();
      const end = opts.end ? parseIsoDate(opts.end, "end", { allowDateOnly: true }) : new Date(Date.now() + 90 * 86400000);
      if (end < start) die("end must be after start");
      const majorOnly = opts.majorOnly ?? true;
      validateBoolean("majorOnly", opts.majorOnly);
      const results = majorOnly
        ? searchMajorTransits(natalLons, start, end, opts)
        : searchTransits(natalLons, start, end, opts);
      out({ start: start.toISOString(), end: end.toISOString(), majorOnly, transits: results });
      break;
    }

    case "horary": {
      const dt = resolveDateInput(opts, { isoKey: "datetime", fallbackIso: new Date().toISOString(), localKey: "moment" });
      const lat = validateLatitude("lat", opts.lat ?? 35.68);
      const lon = validateLongitude("lon", opts.lon ?? 139.69);
      const querentHouse = requireFiniteNumber("querentHouse", opts.querentHouse ?? 1, { integer: true, min: 1, max: 12 });
      const quesitedHouse = requireFiniteNumber("quesitedHouse", opts.quesitedHouse ?? 7, { integer: true, min: 1, max: 12 });
      const result = analyzeHorary(dt, lat, lon, { querentHouse, quesitedHouse });
      out(result);
      break;
    }

    case "progressions": {
      const birthDate = resolveCommandDate(opts, profile, { isoKey: "birthDate", localKey: "birth" });
      const startAge = requireFiniteNumber("startAge", opts.startAge ?? 20, { min: 0 });
      const endAge = requireFiniteNumber("endAge", opts.endAge ?? 30, { min: startAge });
      const results = progressionTimeline(birthDate, startAge, endAge);
      // Convert positions to degrees
      const cleaned = results.map(r => {
        const lons = {};
        for (const [name, lon] of Object.entries(r.eclipticLongitudes)) {
          lons[name] = lon;
        }
        return { age: r.age, date: r.date.toISOString(), eclipticLongitudes: lons };
      });
      out(cleaned);
      break;
    }

    case "solar-return": {
      const birthDate = resolveCommandDate(opts, profile, { isoKey: "birthDate", localKey: "birth" });
      const birthChart = castChart(birthDate);
      const natalSunLon = opts.natalSunLon != null
        ? requireFiniteNumber("natalSunLon", opts.natalSunLon)
        : birthChart.eclipticLongitudes.Sun;
      const year = requireFiniteNumber("year", opts.year ?? new Date().getFullYear(), { integer: true, min: 1 });
      const { lat, lon } = resolveCoordinates(opts, profile, {
        defaultLat: 35.68,
        defaultLon: 139.69,
        context: "lat/lon or a profile with birth coordinates",
      });
      const result = solarReturnChart(natalSunLon, year, birthDate, lat, lon);
      out({
        year,
        returnDate: result.returnDate.toISOString(),
        natalSunLon: result.natalSunLon,
        returnSunLon: result.returnSunLon,
        eclipticLongitudes: result.chart.eclipticLongitudes,
        houses: { cusps: result.houses.cusps, mc: result.houses.mc, asc: result.houses.asc, system: result.houses.system },
      });
      break;
    }

    case "zodiacal-releasing": {
      const birthDate = resolveCommandDate(opts, profile, { isoKey: "birthDate", localKey: "birth" });
      const birthChart = castChart(birthDate);
      const birthCoords = resolveCoordinates(opts, profile, { context: "profile/profilePath with birth coordinates" });
      const birthHouses = computeHouses(birthChart.gmst, birthChart.obliquity, birthCoords.lat, birthCoords.lon);
      const sunLon = requireFiniteNumber("sunLon", opts.sunLon ?? birthChart.eclipticLongitudes.Sun);
      const moonLon = requireFiniteNumber("moonLon", opts.moonLon ?? birthChart.eclipticLongitudes.Moon);
      const ascLon = requireFiniteNumber("ascLon", opts.ascLon ?? birthHouses.asc);
      const years = requireFiniteNumber("years", opts.years ?? 80, { integer: true, min: 1 });
      const maxLevel = requireFiniteNumber("maxLevel", opts.maxLevel ?? 2, { integer: true, min: 1, max: 4 });
      const dayChart = zrIsDayChart(sunLon, ascLon);
      const lot = lotOfFortune(ascLon, sunLon, moonLon, dayChart);
      const periods = generatePeriods(lot, birthDate, years, maxLevel).map(p => ({
        ...p,
        startDate: p.startDate instanceof Date ? p.startDate.toISOString() : p.startDate,
        endDate: p.endDate instanceof Date ? p.endDate.toISOString() : p.endDate,
      }));
      out({ lotOfFortune: lot, lotSign: lonToSign(lot), isDayChart: dayChart, periods });
      break;
    }

    case "houses": {
      const dt = resolveCommandDate(opts, profile, { isoKey: "datetime", localKey: "birth" });
      const { lat, lon } = resolveCoordinates(opts, profile, {
        context: "lat/lon or a profile with birth coordinates",
      });
      const chart = castChart(dt);
      const houses = computeHouses(chart.gmst, chart.obliquity, lat, lon);
      out({ datetime: dt.toISOString(), lat, lon, ...houses });
      break;
    }

    default:
      die(`Unknown command: ${cmd}. Available: chart, lines, score, score-cities, natal-strength, transits, horary, progressions, solar-return, zodiacal-releasing, houses`);
  }
}

main().catch(e => die(e.message));
