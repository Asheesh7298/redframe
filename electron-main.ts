import { app, BrowserWindow, ipcMain, Menu } from "electron";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const data = process.env.REDFRAME_BENCH_PROFILE;
if (data) app.setPath("userData", data);
app.commandLine.appendSwitch("ozone-platform", "x11");

app.on("window-all-closed", () => app.quit());

async function openDashboard() {
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({
    width: 960,
    height: 600,
    useContentSize: true,
    resizable: false,
    show: false,
    webPreferences: { preload: join(app.getAppPath(), "preload.cjs") },
  });
  const html = new URL("./web/index.html", import.meta.url);
  ipcMain.on("desktop:set-title", (event, title: unknown) => {
    if (event.senderFrame?.url === html.href && event.sender === window.webContents &&
        typeof title === "string" && title.length <= 80 && !/[\x00-\x1f\x7f]/.test(title)) {
      window.setTitle(title);
    }
  });
  window.webContents.on("before-input-event", (_, input) => {
    if (input.type === "keyDown" && input.key === "Escape") window.close();
  });

  const firstPaint = new Promise<void>((resolve) => window.once("ready-to-show", resolve));
  await window.loadFile(fileURLToPath(html));
  await firstPaint;
  window.show();
  await window.webContents.executeJavaScript(
    "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))",
  );
  process.stdout.write("REDFRAME_READY\n");
}

void app.whenReady().then(openDashboard).catch((error: unknown) => {
  console.error(error);
  app.exit(1);
});
