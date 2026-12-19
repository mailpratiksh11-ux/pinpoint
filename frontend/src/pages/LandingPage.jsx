import { useEffect, useState } from "react";
import { fetchSummary } from "../api.js";
import { showCookieNotice } from "../ads.js";
import AdSlot from "../components/AdSlot.jsx";
import Nav from "../components/landing/Nav.jsx";
import Hero from "../components/landing/Hero.jsx";
import MapSection from "../components/landing/MapSection.jsx";
import Cities from "../components/landing/Cities.jsx";
import Facets from "../components/landing/Facets.jsx";
import Companies from "../components/landing/Companies.jsx";
import Sources from "../components/landing/Sources.jsx";
import Footer from "../components/landing/Footer.jsx";

export default function LandingPage() {
  const [summary, setSummary] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer;

    // The server nearly always has jobs. If it has none yet (a fresh start),
    // keep the placeholders and quietly try again.
    const start = () => {
      fetchSummary()
        .then((answer) => {
          if (alive) setSummary(answer);
        })
        .catch((error) => {
          if (!alive) return;
          if (error.retry) {
            timer = setTimeout(start, 5000);
            return;
          }
          setFailed(true);
        });
    };
    start();

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Nav />
      <main id="main" tabIndex={-1}>
        <Hero summary={summary} failed={failed} />
        <MapSection summary={summary} hidden={failed} />
        <AdSlot as="div" name="landing" className="wrap ad-wrap" />
        <Cities summary={summary} />
        <Facets />
        <Companies summary={summary} />
        <Sources summary={summary} />
      </main>
      <Footer />
    </>
  );
}
