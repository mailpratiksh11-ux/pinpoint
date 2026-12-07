// Years of experience a job asks for.
//
// The job description is read first: "3+ years", "2-5 years", "1 to 3 yrs",
// "minimum 4 years". A number only counts when "experience" or a similar word
// is close by, so "founded 10 years ago" is ignored. The first such mention
// wins, because the main requirement is usually stated before the extras.
//
// When the description names no years, the title gives an estimate: an
// intern is 0-1 years, a senior 4-8, a staff or lead 7-12, and so on.

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const NUM = `(\\d{1,2}|${Object.keys(WORDS).join("|")})`;
const MENTION = new RegExp(
  `${NUM}\\s*(\\+|plus|or more)?\\s*(?:(?:-|–|—|to)\\s*${NUM}\\s*\\+?)?\\s*(?:years?|yrs?)\\b`,
  "gi",
);
const CONTEXT = /experience|\bexp\b|minimum|at least|background|track record|proven/i;

const toNumber = (s) => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase()]);

/** Open-ended asks ("3+ years") are taken to cover the next three years too. */
const OPEN_SPAN = 3;

export function experienceFromText(text) {
  if (!text) return null;
  for (const m of text.matchAll(MENTION)) {
    const around = text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 70);
    if (!CONTEXT.test(around)) continue;
    let min = toNumber(m[1]);
    let max = m[3] ? toNumber(m[3]) : undefined;
    if (min === undefined || min > 25) continue;
    if (max !== undefined && max < min) [min, max] = [max, min];
    if (max === undefined || max === min || max > 30) return { min, max: min + OPEN_SPAN, open: true };
    return { min, max, open: false };
  }
  return null;
}

// Checked in order; the first match sets the estimate.
const TITLE_LEVELS = [
  [/\b(intern(ship)?s?|trainee|apprentice(ship)?|fresher|new grad(uate)?|graduate|campus|working student)\b/i, 0, 1],
  // A general engineering title at some companies, not a staff-level role.
  [/\bmember of (the )?technical staff\b/i, 2, 8],
  [/\b(principal|distinguished|fellow|director|head of|head,|vp|vice president|chief|cto|ceo|coo|cfo)\b/i, 10, 20],
  [/\b(staff|lead|architect)\b/i, 7, 12],
  [/\b(senior|sr\.?|iii|sde[- ]?(3|iii))\b/i, 4, 8],
  [/\b(manager)\b/i, 4, 10],
  [/\b(junior|jr\.?|entry[- ]level|associate|early career|sde[- ]?(1|i)|engineer[- ]?(1|i))\b/i, 0, 2],
  [/\b(ii|sde[- ]?(2|ii)|engineer[- ]?(2|ii))\b/i, 2, 5],
];
const DEFAULT_LEVEL = [2, 5];

export function experienceFromTitle(title) {
  for (const [pattern, min, max] of TITLE_LEVELS) if (pattern.test(title ?? "")) return { min, max };
  const [min, max] = DEFAULT_LEVEL;
  return { min, max };
}

// Experience levels some job boards attach to a posting (SmartRecruiters ids,
// Workable labels), as years.
const LEVELS = [
  [/intern/i, 0, 1],
  [/entry|graduate|fresher/i, 0, 2],
  [/^associate$/i, 1, 4],
  [/mid|experienced/i, 3, 7],
  [/senior/i, 5, 10],
  [/director/i, 10, 20],
  [/executive/i, 12, 25],
];

/**
 * { expMin, expMax, expOpen, expFrom } for a job: from its description, else
 * the board's experience level, else its title. Only the description counts
 * as stated; the other two are estimates.
 */
export function classifyExperience(title, description, level) {
  const stated = experienceFromText(description);
  if (stated) return { expMin: stated.min, expMax: stated.max, expOpen: stated.open, expFrom: "description" };
  // Some aggregators give the range itself, as years ("2-4", "5+").
  const range = String(level ?? "").trim().match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s*\+?$/);
  if (range) {
    const min = Number(range[1]);
    const max = range[2] ? Number(range[2]) : min === 0 ? 1 : min + OPEN_SPAN;
    return { expMin: min, expMax: max, expOpen: !range[2] && min > 0, expFrom: "level" };
  }
  const byLevel = level && LEVELS.find(([pattern]) => pattern.test(String(level).replace(/_/g, " ")));
  if (byLevel) return { expMin: byLevel[1], expMax: byLevel[2], expOpen: false, expFrom: "level" };
  const guess = experienceFromTitle(title);
  return { expMin: guess.min, expMax: guess.max, expOpen: false, expFrom: "title" };
}
