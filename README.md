# Redframe

Redframe runs a built HTML, CSS, and JavaScript directory in a native Linux desktop window. The runtime is written in Blood and ships Blood Browser as its renderer. Packaged apps need X11 or XWayland and the system X11 and libpng libraries. They run without Chromium, Node.js, or a system WebView.

The Ledger demo uses the same production React bundle in Redframe and Electron. Changing the reporting period changes the numbers and chart and updates the native window title.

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

Set `BLOOD=/absolute/path/to/blood` when the compiler is outside `PATH`. Press Escape to close the demo. Supply your frontend directory in place of `./dist/web`. It must contain `index.html` with relative references to local assets. Use the build output of your frontend tooling. The packaged directory includes the runtime, renderer, assets, and distribution notices. Keep them together when moving or archiving it. Omitting the output path creates `redframe-app` in your working directory.

## How it works

1. The Blood host launches Blood Browser and opens the frontend over a private Chrome DevTools Protocol pipe. It requests a PNG frame and draws it into an X11 window. The native C bindings handle the pipe, PNG decoding, and window operations.
2. The host forwards left mouse presses and releases to the renderer. On release, it captures another frame and applies a pending title update. Frontends can call `window.desktop?.setTitle("My app")` from the entry page. The bridge caps titles at 80 characters and rejects control characters.
3. `redframe build` stages a copy of the frontend and runtime beside the requested output directory and publishes it with a no-replace rename. A failed copy leaves the destination available for retry.

The first version targets trusted local bundles, a fixed 960 × 600 viewport, and interfaces that repaint after a click. It has no continuous animation, scrolling, text input, accessibility tree integration, or hot reload. Bundles that rely on Content Security Policy directives such as `script-src 'self'` can fail to load local assets under `file://`. The private pipe lets Redframe reuse the published renderer without modifying it. PNG encoding, decoding, and copying cost time on every repaint. An embedded renderer with direct access to pixel buffers would remove those copies and require a renderer integration API. Blood Browser determines which web APIs and layout features work.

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

Seven fresh-process launches per runtime on Ubuntu 26.04 x86-64, Intel Core i5-13450HX, using Xvfb at 1280 × 800 × 24. Redframe used Blood Browser 0.1.13. The baseline used Electron 45.8.2.

| Metric | Redframe | Electron |
| --- | ---: | ---: |
| Unpacked distribution | 28.21 MiB | 274.74 MiB |
| Idle process-tree PSS, median | 41.41 MiB | 291.65 MiB |
| Startup to first frame, median | 150.6 ms | 411.9 ms |

The Redframe executable is 0.69 MiB and its renderer is 27.23 MiB. The Electron executable is 224.76 MiB. The distribution column also includes the files needed alongside each executable.

## License

Redframe is licensed under [Apache-2.0](LICENSE). The package includes upstream license notices for Blood, Blood Browser, and React.
