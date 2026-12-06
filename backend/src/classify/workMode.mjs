// Where the work happens: "onsite", "hybrid" or "remote", or null when the
// posting doesn't say.
//
// The job board's own field wins (Lever and Ashby have workplaceType,
// SmartRecruiters marks remote and hybrid). Otherwise the location and title
// are read ("Hybrid - New York", "Remote, India", "In-Office"), and last the
// description, where only plain statements count ("this is a hybrid role",
// "work from office 5 days"), since descriptions also mention remote work in
// passing ("we work with remote teams").

const STATED = {
  onsite: "onsite", "on-site": "onsite", "on site": "onsite", office: "onsite", "in-office": "onsite",
  hybrid: "hybrid",
  remote: "remote",
};

const SHORT_TEXT = [
  ["hybrid", /\bhybrid\b/i],
  ["remote", /\b(remote|work from home|wfh|anywhere)\b/i],
  ["onsite", /\b(in[- ]office|on[- ]?site|office[- ]based|work from office|wfo)\b/i],
];

const DESCRIPTION = [
  ["hybrid", /\b(hybrid (role|position|work|working|model|setup|arrangement|schedule)|(role|position) is hybrid|\d days? (a|per) week in (the )?office)\b/i],
  ["remote", /\b(fully remote|100% remote|remote[- ]first|remote (role|position)|(role|position) is remote|work from anywhere|work from home)\b/i],
  ["onsite", /\b(work from (the )?office|(role|position) is (on[- ]?site|in[- ]office)|on[- ]?site (role|position)|in[- ]office (role|position)|5 days (a|per) week (in|from) (the )?office)\b/i],
];

export function classifyWorkMode({ stated, locations = [], title = "", description = "" }) {
  const fromBoard = stated && STATED[String(stated).toLowerCase().replace(/_/g, " ")];
  if (fromBoard) return fromBoard;
  const short = `${locations.join(" ")} ${title}`;
  for (const [mode, pattern] of SHORT_TEXT) if (pattern.test(short)) return mode;
  for (const [mode, pattern] of DESCRIPTION) if (pattern.test(description)) return mode;
  return null;
}
