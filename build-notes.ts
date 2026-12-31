import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const web = "dist/notes-web";
const out = "dist/notes";
rmSync(web, { recursive: true, force: true });
mkdirSync(web, { recursive: true });
for (const file of ["index.html", "style.css"]) copyFileSync(`notes/${file}`, `${web}/${file}`);
writeFileSync(`${web}/app.js`, stripTypeScriptTypes(readFileSync("notes/app.ts", "utf8")));
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
execFileSync("dist/runtime/redframe", ["build", web, `${out}/runtime`], { stdio: "inherit" });
copyFileSync("notes/launch", `${out}/notes`);
chmodSync(`${out}/notes`, 0o755);
