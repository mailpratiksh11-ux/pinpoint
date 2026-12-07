// Cities a job location can be placed in. A location string is matched
// against each city's aliases as whole words, so "Bangalore, Karnataka"
// and "Bengaluru" both land in Bengaluru. Coordinates are city centres.
export const CITIES = [
  ["bengaluru", "Bengaluru", "India", 12.9716, 77.5946, ["bengaluru", "bangalore", "whitefield", "hsr layout", "koramangala", "indiranagar", "electronic city", "marathahalli"]],
  ["mumbai", "Mumbai", "India", 19.076, 72.8777, ["mumbai", "bombay", "navi mumbai", "thane", "panvel"]],
  ["delhi", "Delhi", "India", 28.6139, 77.209, ["delhi", "new delhi", "ncr"]],
  ["gurugram", "Gurugram", "India", 28.4595, 77.0266, ["gurugram", "gurgaon"]],
  ["noida", "Noida", "India", 28.5355, 77.391, ["noida"]],
  ["hyderabad", "Hyderabad", "India", 17.385, 78.4867, ["hyderabad", "madhapur", "gachibowli", "hitec city"]],
  ["pune", "Pune", "India", 18.5204, 73.8567, ["pune"]],
  ["chennai", "Chennai", "India", 13.0827, 80.2707, ["chennai", "madras", "oragadam"]],
  ["kolkata", "Kolkata", "India", 22.5726, 88.3639, ["kolkata", "calcutta"]],
  ["ahmedabad", "Ahmedabad", "India", 23.0225, 72.5714, ["ahmedabad"]],
  ["jaipur", "Jaipur", "India", 26.9124, 75.7873, ["jaipur"]],
  ["kochi", "Kochi", "India", 9.9312, 76.2673, ["kochi", "cochin"]],
  ["coimbatore", "Coimbatore", "India", 11.0168, 76.9558, ["coimbatore", "kovai"]],
  ["indore", "Indore", "India", 22.7196, 75.8577, ["indore"]],
  ["chandigarh", "Chandigarh", "India", 30.7333, 76.7794, ["chandigarh"]],
  ["lucknow", "Lucknow", "India", 26.8467, 80.9462, ["lucknow"]],
  ["nagpur", "Nagpur", "India", 21.1458, 79.0882, ["nagpur"]],
  ["surat", "Surat", "India", 21.1702, 72.8311, ["surat"]],
  ["vadodara", "Vadodara", "India", 22.3072, 73.1812, ["vadodara", "baroda"]],
  ["visakhapatnam", "Visakhapatnam", "India", 17.6868, 83.2185, ["visakhapatnam", "vizag"]],
  ["vijayawada", "Vijayawada", "India", 16.5062, 80.648, ["vijayawada"]],
  ["hubballi", "Hubballi", "India", 15.3647, 75.124, ["hubballi", "hubli"]],
  ["mysuru", "Mysuru", "India", 12.2958, 76.6394, ["mysuru", "mysore"]],
  ["mangaluru", "Mangaluru", "India", 12.9141, 74.856, ["mangaluru", "mangalore"]],
  ["thiruvananthapuram", "Thiruvananthapuram", "India", 8.5241, 76.9366, ["thiruvananthapuram", "trivandrum"]],
  ["madurai", "Madurai", "India", 9.9252, 78.1198, ["madurai"]],
  ["tiruppur", "Tiruppur", "India", 11.1085, 77.3411, ["tiruppur"]],
  ["bhopal", "Bhopal", "India", 23.2599, 77.4126, ["bhopal"]],
  ["dehradun", "Dehradun", "India", 30.3165, 78.0322, ["dehradun"]],
  ["nashik", "Nashik", "India", 19.9975, 73.7898, ["nashik", "nasik"]],
  ["faridabad", "Faridabad", "India", 28.4089, 77.3178, ["faridabad"]],
  ["ghaziabad", "Ghaziabad", "India", 28.6692, 77.4538, ["ghaziabad"]],
  ["ludhiana", "Ludhiana", "India", 30.901, 75.8573, ["ludhiana"]],
  ["jammu", "Jammu", "India", 32.7266, 74.857, ["jammu"]],
  ["srinagar", "Srinagar", "India", 34.0837, 74.7973, ["srinagar"]],
  ["bhubaneswar", "Bhubaneswar", "India", 20.2961, 85.8245, ["bhubaneswar"]],
  ["guwahati", "Guwahati", "India", 26.1445, 91.7362, ["guwahati"]],
  ["patna", "Patna", "India", 25.5941, 85.1376, ["patna"]],
  ["ranchi", "Ranchi", "India", 23.3441, 85.3096, ["ranchi"]],
  ["raipur", "Raipur", "India", 21.2514, 81.6296, ["raipur"]],
  ["jodhpur", "Jodhpur", "India", 26.2389, 73.0243, ["jodhpur"]],
  ["udaipur", "Udaipur", "India", 24.5854, 73.7125, ["udaipur"]],
  ["agra", "Agra", "India", 27.1767, 78.0081, ["agra"]],
  ["amritsar", "Amritsar", "India", 31.634, 74.8723, ["amritsar"]],
  ["kolhapur", "Kolhapur", "India", 16.705, 74.2433, ["kolhapur"]],
  ["goa", "Goa", "India", 15.2993, 74.124, ["goa", "panaji", "panjim"]],
  ["singapore", "Singapore", "Singapore", 1.3521, 103.8198, ["singapore"]],
  ["dubai", "Dubai", "UAE", 25.2048, 55.2708, ["dubai"]],
  ["telaviv", "Tel Aviv", "Israel", 32.0853, 34.7818, ["tel aviv"]],
  ["london", "London", "UK", 51.5074, -0.1278, ["london"]],
  ["dublin", "Dublin", "Ireland", 53.3498, -6.2603, ["dublin"]],
  ["amsterdam", "Amsterdam", "Netherlands", 52.3676, 4.9041, ["amsterdam"]],
  ["paris", "Paris", "France", 48.8566, 2.3522, ["paris"]],
  ["berlin", "Berlin", "Germany", 52.52, 13.405, ["berlin"]],
  ["munich", "Munich", "Germany", 48.1351, 11.582, ["munich", "münchen"]],
  ["zurich", "Zurich", "Switzerland", 47.3769, 8.5417, ["zurich", "zürich"]],
  ["madrid", "Madrid", "Spain", 40.4168, -3.7038, ["madrid"]],
  ["barcelona", "Barcelona", "Spain", 41.3874, 2.1686, ["barcelona"]],
  ["stockholm", "Stockholm", "Sweden", 59.3293, 18.0686, ["stockholm"]],
  ["warsaw", "Warsaw", "Poland", 52.2297, 21.0122, ["warsaw"]],
  ["toronto", "Toronto", "Canada", 43.6532, -79.3832, ["toronto"]],
  ["vancouver", "Vancouver", "Canada", 49.2827, -123.1207, ["vancouver"]],
  ["newyork", "New York", "USA", 40.7128, -74.006, ["new york", "nyc", "brooklyn", "manhattan"]],
  ["sanfrancisco", "San Francisco", "USA", 37.7749, -122.4194, ["san francisco", "sf"]],
  ["sanjose", "San Jose", "USA", 37.3382, -121.8863, ["san jose"]],
  ["paloalto", "Palo Alto", "USA", 37.4419, -122.143, ["palo alto", "menlo park"]],
  ["mountainview", "Mountain View", "USA", 37.3861, -122.0839, ["mountain view", "sunnyvale"]],
  ["seattle", "Seattle", "USA", 47.6062, -122.3321, ["seattle", "bellevue", "redmond"]],
  ["losangeles", "Los Angeles", "USA", 34.0522, -118.2437, ["los angeles", "santa monica"]],
  ["austin", "Austin", "USA", 30.2672, -97.7431, ["austin"]],
  ["denver", "Denver", "USA", 39.7392, -104.9903, ["denver", "boulder"]],
  ["chicago", "Chicago", "USA", 41.8781, -87.6298, ["chicago"]],
  ["boston", "Boston", "USA", 42.3601, -71.0589, ["boston", "cambridge, ma"]],
  ["washingtondc", "Washington DC", "USA", 38.9072, -77.0369, ["washington, dc", "washington dc", "washington, d.c.", "washington d.c."]],
  ["santaclara", "Santa Clara", "USA", 37.3541, -121.9552, ["santa clara"]],
  ["nashville", "Nashville", "USA", 36.1627, -86.7816, ["nashville"]],
  ["houston", "Houston", "USA", 29.7604, -95.3698, ["houston"]],
  ["montreal", "Montreal", "Canada", 45.5019, -73.5674, ["montreal", "montréal"]],
  ["lisbon", "Lisbon", "Portugal", 38.7223, -9.1393, ["lisbon", "lisboa"]],
  ["milan", "Milan", "Italy", 45.4642, 9.19, ["milan", "milano"]],
  ["belgrade", "Belgrade", "Serbia", 44.7866, 20.4489, ["belgrade"]],
  ["manila", "Manila", "Philippines", 14.5995, 120.9842, ["manila", "taguig", "makati"]],
  ["mohali", "Mohali", "India", 30.7046, 76.7179, ["mohali", "sas nagar"]],
  ["atlanta", "Atlanta", "USA", 33.749, -84.388, ["atlanta"]],
  ["miami", "Miami", "USA", 25.7617, -80.1918, ["miami"]],
  ["mexicocity", "Mexico City", "Mexico", 19.4326, -99.1332, ["mexico city", "ciudad de méxico"]],
  ["saopaulo", "São Paulo", "Brazil", -23.5505, -46.6333, ["são paulo", "sao paulo"]],
  ["sydney", "Sydney", "Australia", -33.8688, 151.2093, ["sydney"]],
  ["melbourne", "Melbourne", "Australia", -37.8136, 144.9631, ["melbourne"]],
  ["tokyo", "Tokyo", "Japan", 35.6762, 139.6503, ["tokyo"]],
  ["seoul", "Seoul", "South Korea", 37.5665, 126.978, ["seoul"]],
  ["jakarta", "Jakarta", "Indonesia", -6.2088, 106.8456, ["jakarta"]],
  ["kualalumpur", "Kuala Lumpur", "Malaysia", 3.139, 101.6869, ["kuala lumpur"]],
].map(([id, name, country, lat, lng, aliases]) => ({ id, name, country, lat, lng, aliases }));

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const MATCHERS = CITIES.map((city) => ({
  id: city.id,
  pattern: new RegExp(
    `(^|[^\\p{L}])(${city.aliases.map(escape).join("|")})(?=$|[^\\p{L}])`,
    "iu",
  ),
}));

/** City ids named in any of the given location strings, without repeats. */
export function matchCities(locations) {
  const found = new Set();
  for (const location of locations) {
    if (!location) continue;
    for (const { id, pattern } of MATCHERS) {
      if (pattern.test(location)) found.add(id);
    }
  }
  return [...found];
}

export const isRemote = (locations) => locations.some((l) => /\bremote\b/i.test(l ?? ""));
