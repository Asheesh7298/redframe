import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const runtime = [
  "redframe", "blood-browser", "REDFRAME-LICENSE", "BLOOD-LICENSE", "BLOOD-BROWSER-LICENSE",
  "BLOOD-BROWSER-NOTICES", "BLOOD-THIRD-PARTY-NOTICES.md", "BLOOD-UNICODE-LICENSE.txt",
];
const notes = [
  "notes", ...runtime.map(file => "runtime/" + file),
  "runtime/app/index.html", "runtime/app/app.js", "runtime/app/style.css",
];
const output = "dist/release";
const stage = mkdtempSync("dist/.verify-");
const extracted = join(stage, "extracted packages");

function inspect(root: string, files: string[]) {
  const contents = readdirSync(root, { recursive: true, encoding: "utf8" });
  const directories = new Set(files.map(dirname));
  directories.delete(".");
  assert.deepEqual(contents.sort(), [...directories, ...files].sort(), `Unexpected files in ${root}`);
  for (const file of files) {
    const info = lstatSync(join(root, file));
    assert(info.isFile() && info.size > 0 && info.nlink === 1, `Invalid file: ${file}`);
    if (["notes", "redframe", "blood-browser"].includes(basename(file))) {
      assert(info.mode & 0o100, `Missing execute permission: ${file}`);
    }
  }
}

function pack(source: string, name: string, files: string[]) {
  inspect(join("dist", source), files);
  const directory = `${name}-${version}-linux-x64`;
  const archive = directory + ".tar.gz";
  const path = join(stage, archive);
  execFileSync("tar", [
    "--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "--mode=go-w",
    "--transform", `s,^${source},${directory},`, "-czf", path, "-C", "dist", source,
  ]);
  execFileSync("tar", ["-xzf", path, "-C", extracted]);
  const root = join(extracted, directory);
  inspect(root, files);
  const bytes = readFileSync(path);
  console.log(`${archive} (${bytes.length} bytes)`);
  return { root, archive, hash: createHash("sha256").update(bytes).digest("hex") };
}

try {
  mkdirSync(extracted);
  const cli = pack("runtime", "redframe", runtime);
  const demo = pack("notes", "redframe-notes", notes);
  const packages = [cli, demo];
  const sums = packages.map(pkg => `${pkg.hash}  ${pkg.archive}\n`).join("");
  writeFileSync(join(stage, "SHA256SUMS"), sums);
  execFileSync("sha256sum", ["--check", "SHA256SUMS"], { cwd: stage, stdio: "inherit" });
  for (const [test, root] of [["assets.ts", cli.root], ["notes-test.ts", demo.root]] as const) {
    execFileSync("xvfb-run", ["-a", process.execPath, test, root], { stdio: "inherit" });
  }
  mkdirSync(output, { recursive: true });
  for (const file of [cli.archive, demo.archive, "SHA256SUMS"]) {
    renameSync(join(stage, file), join(output, file));
  }
  console.log(`Verified packages in ${output}`);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
