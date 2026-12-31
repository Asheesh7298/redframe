# Test Redframe v0.1.0

This Linux preview has two independent downloads. **Choose Notes** to test desktop behavior without writing code. Choose the runtime to try packaging a web interface. Both include Blood Browser. You can run either without installing Node.js, Blood or Electron.

## Check your desktop

Use Linux x86-64 with AVX2, glibc 2.34 or newer, X11 or XWayland, libX11 and libpng16. Run from a terminal inside your desktop session. These commands should show `x86_64`, `avx2`, a compatible glibc version and a nonempty display.

```sh
uname -m
grep -m1 -wo avx2 /proc/cpuinfo
getconf GNU_LIBC_VERSION
echo "$DISPLAY"
```

## Download and verify

Open the [v0.1.0 release](https://github.com/Asheesh7298/redframe/releases/tag/v0.1.0). Save **SHA256SUMS** and one or both **linux-x64.tar.gz** archives in a new directory. The source code downloads require building from source.

Run this in that directory. Check that every archive you downloaded appears with `OK`. Stop if any file fails or is missing from the output. The checksums detect download errors. The preview is unsigned.

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

## Test Notes

```sh
tar -xzf redframe-notes-0.1.0-linux-x64.tar.gz
./redframe-notes-0.1.0-linux-x64/notes
```

- [ ] Press Ctrl+N. Type `Garden` as the title, press Tab and enter two lines containing `tomatoes` and `basil`.
- [ ] Create a second note titled `Shopping`. Press Ctrl+K and search for `BASIL`. Only Garden should appear in the list.
- [ ] Select Garden. Resize the window, click in the body and edit the second line. Check that the cursor and text stay aligned.
- [ ] Close and reopen Notes with the same command. Select Garden and confirm your edits survived.
- [ ] Select Shopping, click Delete and confirm. Reopen Notes and check that Garden remains and Shopping is gone.
- [ ] Press Escape to exit. The terminal should return to the prompt.

Use sample data. Notes stores unencrypted text in `$XDG_DATA_HOME/redframe-notes` or `~/.local/share/redframe-notes` by default. Removing the extracted folder leaves that data in place. Always launch through `notes` to use this profile.

## Test the runtime

Use a fresh directory containing the verified runtime archive. This sample works offline. Exit the first window with Escape before running the build.

```sh
tar -xzf redframe-0.1.0-linux-x64.tar.gz
mkdir sample
printf '%s\n' '<!doctype html><title>Sample</title><h1>Redframe</h1><input placeholder="Type here">' > sample/index.html
./redframe-0.1.0-linux-x64/redframe dev ./sample
./redframe-0.1.0-linux-x64/redframe build ./sample ./sample-app
./sample-app/redframe
```

- [ ] Both windows should show the heading and accept typing in the input.
- [ ] Move the entire `sample-app` folder elsewhere and launch its `redframe` executable again. Check that it works without the source directory.

For your own app, replace `./sample` with a trusted built frontend directory containing `index.html`. Pick a new output directory for every build. Keep the executable, renderer, frontend and notices together.

## Known limits and feedback

The preview was tested on Ubuntu 26.04 under virtual X11. Physical desktops and other distributions still need testing. Input supports printable ASCII. Input method editors and continuous animation are unsupported. The viewport is capped at 3840 × 2160. Web API support depends on Blood Browser. Electron and Node.js APIs are unavailable.

[Report a bug](https://github.com/Asheesh7298/redframe/issues/new?template=bug.yml) with your archive name, environment, steps and expected and actual results. Reports are public. Remove personal information and private note contents before attaching screenshots or logs.
