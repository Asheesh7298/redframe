import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

// Keep X11 credentials, but drop build-time library paths and developer tools.
export function appEnvironment(home: string) {
  const bin = join(home, "bin");
  mkdirSync(bin);
  for (const command of ["mkdir", "dirname"]) {
    symlinkSync("/usr/bin/" + command, join(bin, command));
  }
  return {
    DISPLAY: process.env.DISPLAY,
    XAUTHORITY: process.env.XAUTHORITY,
    HOME: home,
    PATH: bin,
    LANG: "C.UTF-8",
  };
}
