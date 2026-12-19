import { createRoot } from "react-dom/client";
import "../tokens.css";
import "../landing.css";
import LandingPage from "../pages/LandingPage.jsx";

// Links made before the landing page existed put filters on "/". Send them on.
const MAP = `${import.meta.env.BASE_URL}map/`;
if (/[?&](range|exp|role|mode|city|q|saved|sort)=/.test(location.search)) {
  location.replace(`${MAP}${location.search}`);
}

createRoot(document.getElementById("root")).render(<LandingPage />);
