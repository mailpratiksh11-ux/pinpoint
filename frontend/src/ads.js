// Google AdSense slots. The server adds window.PINPOINT_ADS to each page only
// when ADSENSE_CLIENT is set; otherwise everything here does nothing, so the
// site has no ads, no ad script and no cookie notice.
const ADS = window.PINPOINT_ADS ?? null;

export const adsEnabled = Boolean(ADS?.client);

/**
 * A labelled ad unit for one of the configured slots ("landing", "list"),
 * or null when that slot isn't set up. Call fillAds() after it is in the page.
 */
export function adSlot(name) {
  const slot = ADS?.slots?.[name];
  if (!adsEnabled || !slot) return null;
  const box = document.createElement("div");
  box.className = "ad-slot";
  const label = document.createElement("span");
  label.className = "ad-label";
  label.textContent = "Advertisement";
  const unit = document.createElement("ins");
  unit.className = "adsbygoogle";
  unit.style.display = "block";
  unit.dataset.adClient = ADS.client;
  unit.dataset.adSlot = slot;
  unit.dataset.adFormat = "auto";
  unit.dataset.fullWidthResponsive = "true";
  box.append(label, unit);
  return box;
}

/** Ask AdSense to fill every ad unit in `root` that hasn't been filled yet. */
export function fillAds(root = document) {
  for (const unit of root.querySelectorAll("ins.adsbygoogle:not([data-pinpoint-filled])")) {
    unit.dataset.pinpointFilled = "1";
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // A blocked or failed ad script leaves an empty, labelled box.
    }
  }
}

// ---------- Cookie notice ----------

const NOTICE_KEY = "pinpoint:cookie-notice";

/**
 * A small notice that ads use cookies, with a link to the privacy policy.
 * Shown only when ads are on, until dismissed. Visitors in the EEA and UK get
 * Google's own consent message, set up under AdSense > Privacy & messaging.
 */
export function showCookieNotice(privacyHref) {
  if (!adsEnabled) return;
  try {
    if (localStorage.getItem(NOTICE_KEY)) return;
  } catch {
    // Without storage the notice shows on each visit; that is acceptable.
  }
  const bar = document.createElement("div");
  bar.className = "cookie-notice";
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Cookie notice");
  const text = document.createElement("p");
  text.append("Pinpoint shows ads from Google, which uses cookies to choose them. ");
  const link = Object.assign(document.createElement("a"), { href: privacyHref, textContent: "Privacy policy" });
  text.append(link);
  const ok = Object.assign(document.createElement("button"), { type: "button", textContent: "OK" });
  ok.addEventListener("click", () => {
    try {
      localStorage.setItem(NOTICE_KEY, new Date().toISOString());
    } catch {
      // Ignore; the notice just closes for now.
    }
    bar.remove();
  });
  bar.append(text, ok);
  document.body.append(bar);
}
