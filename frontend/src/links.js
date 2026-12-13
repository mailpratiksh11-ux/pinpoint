// Links that respect BASE_PATH, so the site works at / or /pinpoint/.
export const MAP_PATH = `${import.meta.env.BASE_URL}map/`;

/** A link into the map with the given filters. */
export const mapLink = (params) => `${MAP_PATH}?${new URLSearchParams(params)}`;
