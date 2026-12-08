import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./tokens.css";
import "./landing.css";
import { fetchSummary } from "./api.js";
import { ago, companyHue, freshness, initials } from "./format.js";
import { pinPosition } from "./pins.js";
import { addBasemap } from "./basemap.js";
import { initTheme } from "./theme.js";
import { adSlot, fillAds, showCookieNotice } from "./ads.js";

initTheme();

// One labelled ad below the hero, when AdSense is set up on the server.
const landingAd = adSlot("landing");
if (landingAd) {
  const holder = document.getElementById("ad-landing");
  holder.append(landingAd);
  holder.hidden = false;
  fillAds(holder);
}
showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);

const MAP = `${import.meta.env.BASE_URL}map/`;
const $ = (id) => document.getElementById(id);
const count = (n) => Number(n).toLocaleString();

// Links made before the landing page existed put filters on "/". Send them on.
if (/[?&](range|exp|role|mode|city|q|saved|sort)=/.test(location.search)) {
  location.replace(`${MAP}${location.search}`);
}

/** A link into the map with the given filters. */
const mapLink = (params) => `${MAP}?${new URLSearchParams(params)}`;

function el(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of [].concat(children)) node.append(child);
  return node;
}

// ---------- Hero map ----------

function heroMap(city) {
  const map = L.map("hero-map", {
    zoomControl: false,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    touchZoom: false,
    attributionControl: false,
  }).setView([city.lat, city.lng], 12);
  // Credit in the top corner, clear of the caption along the bottom.
  L.control.attribution({ position: "topright", prefix: false }).addTo(map);
  addBasemap(map, { labels: false });

  // Newest first, so the freshest pins land first and sit on top.
  const pins = [...city.pins].sort((a, b) => (b.newest ?? "").localeCompare(a.newest ?? ""));
  pins.forEach((pin, i) => {
    const fresh = freshness(Date.parse(pin.newest));
    const size = Math.round(5 + Math.min(7, Math.log2(pin.jobs + 1) * 1.6));
    const icon = L.divIcon({
      className: "",
      html: `<span class="hero-pin f${fresh}" style="width:${size}px;height:${size}px;--delay:${Math.min(i * 18, 1400)}ms"></span>`,
      iconSize: [size, size],
    });
    L.marker(pinPosition(pin.company, city, pin.office), {
      icon,
      title: `${pin.name}, ${pin.jobs} ${pin.jobs === 1 ? "role" : "roles"}`,
      zIndexOffset: (pins.length - i) * 10,
      // The dots are shortcuts for the mouse; the caption link is the keyboard route in.
      keyboard: false,
    })
      .on("click", () => location.assign(mapLink({ city: city.id, q: pin.name })))
      .addTo(map);
  });

  // The whole figure is a way into that city.
  $("hero-map").addEventListener("click", (e) => {
    if (!e.target.closest(".hero-pin")) location.assign(mapLink({ city: city.id }));
  });
}

// ---------- Sections ----------

function fillHero(s) {
  const stat = (value, label) =>
    el("div", { className: "stat" }, [
      el("strong", { textContent: count(value) }),
      el("span", { textContent: label }),
    ]);
  $("live").replaceChildren(
    stat(s.jobs, "open roles"),
    stat(s.companies, "companies"),
    stat(s.india.jobs, "roles in India"),
    stat(s.recent.week, "posted this week"),
  );

  const select = $("city");
  for (const c of s.topCities) {
    select.append(el("option", { value: c.id, textContent: `${c.name} (${count(c.jobs)})` }));
  }

  const hero = s.heroCity;
  if (hero?.lat) {
    const roles = hero.pins.reduce((n, p) => n + p.jobs, 0);
    $("hero-caption").replaceChildren(
      el("a", { href: mapLink({ city: hero.id }), textContent: hero.name }),
      ` · ${count(roles)} roles at ${count(hero.pins.length)} companies`,
    );
    heroMap(hero);
  }
}

function fillCities(s) {
  const max = Math.max(...s.topCities.map((c) => c.jobs), 1);
  $("city-list").replaceChildren(
    ...s.topCities.map((c, i) =>
      el("li", {}, [
        el("a", { href: mapLink({ city: c.id }), className: "city-row" }, [
          el("span", { className: "city-rank", textContent: String(i + 1).padStart(2, "0") }),
          el("span", { className: "city-name", textContent: c.name }),
          el("span", { className: "city-bar", ariaHidden: "true" }, [
            el("span", { style: `width:${Math.max(2, (c.jobs / max) * 100)}%` }),
          ]),
          el("span", { className: "city-count" }, [
            el("strong", { textContent: count(c.jobs) }),
            el("span", { textContent: `${count(c.week)} this week` }),
          ]),
        ]),
      ]),
    ),
  );
}

function fillCompanies(s) {
  $("companies-lede").textContent = `${count(s.india.companies)} companies have open roles in Indian cities. These have the most right now.`;
  $("company-grid").replaceChildren(
    ...s.topCompanies.map((c) =>
      el("li", {}, [
        el("a", {
          href: mapLink({ q: c.name, range: "any" }),
          className: "company",
          title: `${c.name}: ${count(c.jobs)} open roles in India`,
        }, [
          el("span", { className: "avatar", style: `--hue:${companyHue(c.slug)}`, ariaHidden: "true", textContent: initials(c.name) }),
          el("span", { className: "company-name", textContent: c.name }),
          el("span", { className: "company-count" }, [
            count(c.jobs),
            el("span", { className: "visually-hidden", textContent: " roles" }),
          ]),
          el("span", { className: "company-arrow", ariaHidden: "true", textContent: "→" }),
        ]),
      ]),
    ),
  );
}

// ---------- Search ----------

$("search").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  const params = {};
  const q = String(data.get("q") ?? "").trim();
  if (q) params.q = q;
  if (data.get("city")) params.city = data.get("city");
  location.assign(Object.keys(params).length ? mapLink(params) : MAP);
});

// ---------- Start ----------

// The server nearly always has jobs. If it has none yet (a fresh start), keep
// the "Counting…" line and quietly try again.
function start() {
  fetchSummary()
    .then((s) => {
      fillHero(s);
      fillCities(s);
      fillCompanies(s);
      $("updated").textContent = `Last read ${ago(Date.parse(s.generatedAt))}. Each company's board is read again, and closed roles drop off.`;
    })
    .catch((error) => {
      if (error.retry) {
        setTimeout(start, 5_000);
        return;
      }
      document.querySelector(".hero-map").hidden = true;
      $("live").textContent = "Live numbers couldn't load right now. The map still has every job.";
    });
}
start();
