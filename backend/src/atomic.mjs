// Write a file in one step: a reader never sees half a file, and two writers
// (the hourly server and a manual `npm run fetch`) do not fight over one
// temporary path. Each write gets its own, so the loser of a race renames
// nothing rather than failing on a file the winner already moved.
import { rename, writeFile } from "node:fs/promises";

let counter = 0;

export async function writeAtomic(file, text) {
  const temporary = `${file}.${process.pid}.${Date.now()}.${counter++}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, file);
}
