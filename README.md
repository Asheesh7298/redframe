# Redframe

Redframe runs a built HTML, CSS, and JavaScript directory in a native Linux desktop window. The runtime is written in Blood and ships Blood Browser as its renderer. Packaged apps need X11 or XWayland and the system X11 and libpng libraries. They run without Chromium, Node.js, or a system WebView.

The Ledger demo uses the same production React bundle in Redframe and Electron. Changing the reporting period changes the numbers and chart and updates the native window title.

## Try the Linux preview

[Download v0.1.0](https://github.com/Asheesh7298/redframe/releases/tag/v0.1.0) and follow the [tester guide](TESTING.md) to verify and run the archives. Choose Notes to try a standalone application or the runtime to package your own frontend. Both require Linux x86-64 with AVX2 and X11 or XWayland. [Report a bug](https://github.com/Asheesh7298/redframe/issues/new?template=bug.yml).

## Build and run

Use Linux x86-64 with AVX2, [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang 16 or newer, and the X11 and libpng development libraries. On Debian or Ubuntu, the development packages are `libx11-dev` and `libpng-dev`. Use Node.js 24.12 or newer to build the demo. The build downloads and verifies the pinned [Blood Browser 0.1.13](https://github.com/context-dot-dev/blood-browser/releases/tag/v0.1.13) Linux binary.

From this directory, run the following.

```sh
npm ci
npm run build
export PATH="$PWD/dist/runtime:$PATH"
redframe dev ./dist/web
redframe build ./dist/web ./dist/demo-app
./dist/demo-app/redframe
```

Set `BLOOD=/absolute/path/to/blood` when the compiler is outside `PATH`. Press Escape to close the demo. Supply your frontend directory in place of `./dist/web`. It must contain `index.html` with relative or root-relative references to local assets. Use the build output of your frontend tooling. The packaged directory includes the runtime, renderer, assets, and distribution notices. Keep them together when moving or archiving it. Omitting the output path creates `redframe-app` in your working directory.

## Try Notes offline

After building Redframe, package and launch the [Notes demo](notes).

```sh
npm run build:notes
./dist/notes/notes
```

Press Ctrl+N to create a note, type its title and press Tab to write the body. Ctrl+K focuses search. Search checks titles and bodies. Select a result to edit it. Deleting a note takes two clicks. Close and reopen Notes to check autosave.

Keep the entire `dist/notes` directory together and launch it through `notes`. This shell launcher creates a private Blood Browser profile at `$XDG_DATA_HOME/redframe-notes` (default `~/.local/share/redframe-notes`). The TypeScript frontend saves the whole collection to local storage on every edit. Use small collections and avoid sensitive data. The files are unencrypted. If the saved notes value is malformed, the editor disables changes to preserve it.

Launching the runtime directly uses temporary storage by default. To persist local storage and cookies for your own app, set `REDFRAME_PROFILE` to an absolute path to an existing directory you own with mode 0700. Use a separate profile for each trusted app because Redframe apps share a web origin.

Run `npm run test:notes` with the desktop test dependencies below. It rebuilds the package and uses a temporary data directory to check editing, search, deletion, persistence and malformed data across four launches.

## How it works

1. The Blood host launches Blood Browser and opens the frontend over a private Chrome DevTools Protocol pipe. It requests a PNG frame and draws it into an X11 window. The native C bindings handle the pipe, PNG decoding, and window operations.
2. The host forwards left mouse clicks, key presses and releases, and vertical wheel steps of 48 CSS pixels. It captures a new frame after input and resizing and applies pending title changes. Frontends can call `window.desktop?.setTitle("My app")` from the entry page. The bridge caps titles at 80 characters and rejects control characters.
3. `redframe build` stages a copy of the frontend and runtime beside the requested output directory and publishes it with a no-replace rename. A failed copy leaves the destination available for retry.

The first version targets trusted local bundles and interfaces that repaint in response to input. Text entry supports printable ASCII. Input method editors and continuous animation are still unsupported. The private pipe lets Redframe reuse the published renderer without modifying it. PNG encoding, decoding, and copying cost time on every repaint. An embedded renderer with direct access to pixel buffers would remove those copies and require a renderer integration API. Blood Browser determines which web APIs and layout features work.

## Local assets

Development and packaged windows open `https://redframe.invalid/index.html`. This is a virtual origin inside Blood Browser. Redframe intercepts requests for that origin through the private browser pipe and reads the corresponding files from the frontend directory. The runtime opens no listening port. JavaScript modules, styles, fonts and images share one origin, so the frontend can keep its existing `'self'` content security policy.

Use a directory of built, public frontend assets. Redframe handles GET and HEAD, strips the query before decoding the path, and chooses a media type from the file extension. Missing files, paths containing parent segments after decoding, and symbolic links return 404 and produce a diagnostic on standard error. Redframe buffers each asset in memory. External services still require network access.

Run `npm run test:assets` after building. The test requires `xvfb`, `xauth`, `xdotool`, `tar` and DejaVu Sans from `fonts-dejavu-core`. Set `TEST_FONT` to an alternate TrueType font path if needed. It exercises development mode and a freshly extracted package after removing the original files. It also checks that an inline script stays blocked and that delayed fetches receive responses while the window is idle.

On Linux hosts that permit unprivileged user and network namespaces, use `unshare -Urn npm run test:assets` to repeat the test with networking disabled.

## Desktop input and resizing

Redframe opens at 960 × 600. The window requests a minimum size of 240 × 160 and caps the viewport at 3840 × 2160 to bound frame allocations. Resizing changes the browser viewport and recreates the X11 image so the page can reflow. The PNG and protocol buffers retain capacity for the largest viewport used in the session.

Use Tab and Shift+Tab to move focus. The host forwards editing and navigation keys and includes Shift, Ctrl, Alt and Super modifier flags in keyboard events. Pages can handle shortcuts through `keydown`. Escape closes the application.

Run `npm run test:desktop` with `xvfb`, `xauth`, `xdotool` and `x11-apps` installed. The packaged [desktop fixture](tests/desktop/index.html) exercises text editing, focus order, Ctrl+A and a page-defined Ctrl+K shortcut. The test checks pixels before clicking the repositioned button at three window sizes, then closes the window and checks that the renderer exited.

## Typing and scrolling test

After building Redframe, install `xvfb`, `xauth` and `xdotool`. Run `npm run test:rendering` to package the [standalone fixture](tests/rendering/index.html) and run it on a 24-bit virtual X11 display. The test compiles a small X11 helper with `cc` or `$CC`.

The helper sends synthetic events at a fixed cadence and samples two pixels about once per millisecond. One encodes the length of the correctly typed alphabet prefix. The other identifies the first visible row in a 200-row list. Latency runs from sending an event until the X server returns pixels reflecting it. Physical display refresh and keyboard hardware delays fall outside this measurement.

The test checks progress during input, the final state in each direction and clean shutdown. The JSON output counts distinct visible updates and reports how many inputs took longer than one event interval (`overInterval`). If a frame covers several inputs, each receives the timestamp of that first observed frame.

### Results on Ubuntu 26.04 with an Intel Core i5-13450HX

Each cell shows the range of 95th-percentile input latencies across three runs at 960 × 600. The baseline already included text and wheel forwarding. The optimized path lets libpng write into the X11 image directly when the pixel layout matches. Other layouts use per-pixel conversion.

| Input | Per-pixel conversion | Direct decode |
| --- | ---: | ---: |
| 26 letters at 10/s | 22.7–24.7 ms | 16.8–22.4 ms |
| 60 downward steps at 30/s | 20.8–25.5 ms | 16.8–19.0 ms |
| 60 upward steps at 60/s | 29.0–145.7 ms | 16.7–18.0 ms |

All 146 states appeared in each run. The current renderer is usable for this fixture. At 60 events per second, some updates took longer than the 16.7 ms between events. Heavier pages and sustained animation need separate measurements.

## Verify Linux release archives

After `npm ci`, run `npm run verify:release` on Linux x86-64. Install the build and test dependencies above, GNU tar, gzip, coreutils and util-linux. The host must allow `unshare -Ucn` to isolate networking while keeping the current user ID. The build downloads the pinned renderer. The desktop, rendering and extracted archive tests then run offline under Xvfb.

The verifier checks the file list, nonempty notices and executable permissions before and after extraction. It runs the extracted CLI in development and build modes and exercises Notes across four launches. Each app gets a temporary home directory and a search path containing only `mkdir` and `dirname`. These checks still use the host's shared libraries and fonts.

A successful run puts the versioned runtime and Notes archives and `SHA256SUMS` in `dist/release`. Check both downloads together with the following command.

```sh
(cd dist/release && sha256sum --check SHA256SUMS)
```

Checksums detect corruption. The archives are unsigned. A failed test leaves earlier verified packages in place, so check the command's exit status before distributing files.

## Benchmark

Install `xvfb`, `xauth`, `xdotool`, and `x11-apps` (for `xwd`). Build both runtimes from the same frontend bundle. The benchmark reads the package from `dist/redframe-app`. Archive or rename an earlier package at that path before building a fresh one.

```sh
npm run build -- --with-electron
./dist/runtime/redframe build ./dist/web ./dist/redframe-app
xvfb-run -a -s "-screen 0 1280x800x24" node benchmark.ts 7 > dist/benchmark.json
```

The benchmark alternates launch order and starts a new process on every run. Time runs from process launch until the runtime signals that its first frontend frame is ready. OS file caches remain in use. Idle memory is the sum of proportional set size (PSS) from the app’s process tree one second after readiness. Package size sums the bytes in the unpacked distribution, including the renderer, runtime dependencies shipped in the package, and frontend files. The comparison uses the host’s X11 and shared libraries and Electron’s standard process model.

Every sample checks that Month and Week change the rendered window pixels and native title and that Escape exits cleanly. The results describe this dashboard on this host. They do not measure general web compatibility or animation performance.

### Measured result

The initial [Ledger benchmark](https://github.com/Asheesh7298/redframe/tree/22348a4) used seven fresh-process launches per runtime on Ubuntu 26.04 x86-64, Intel Core i5-13450HX, using Xvfb at 1280 × 800 × 24. Redframe used Blood Browser 0.1.13. The baseline used Electron 45.8.2.

| Metric | Redframe | Electron |
| --- | ---: | ---: |
| Unpacked distribution | 28.21 MiB | 274.74 MiB |
| Idle process-tree PSS, median | 41.41 MiB | 291.65 MiB |
| Startup to first frame, median | 150.6 ms | 411.9 ms |

The Redframe executable is 0.69 MiB and its renderer is 27.23 MiB. The Electron executable is 224.76 MiB. The distribution column also includes the files needed alongside each executable.

## License

Redframe is licensed under [Apache-2.0](LICENSE). The package includes upstream license notices for Blood, Blood Browser, and React.
