// Saved jobs stay in this browser only.
const KEY = "pinpoint:saved";

function load() {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export const saved = load();

export function toggleSaved(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...saved]));
  } catch {
    // Storage can be full or blocked; the choice still holds until reload.
  }
  return saved.has(id);
}
