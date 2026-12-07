import "./tokens.css";
import "./landing.css";
import { initTheme } from "./theme.js";
import { showCookieNotice } from "./ads.js";

initTheme();
showCookieNotice(`${import.meta.env.BASE_URL}privacy/`);
