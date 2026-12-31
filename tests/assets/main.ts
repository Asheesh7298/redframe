import { label } from "./label.js";

const button = document.querySelector("button")!;
let result = "Waiting";
button.onclick = () => window.desktop?.setTitle(result);

async function checkAssets() {
  if ("inlineRan" in window) return "Inline script ran";
  if (getComputedStyle(button).width !== "240px") return "CSS failed";
  const fonts = await document.fonts.load("20px Sample");
  if (fonts.length !== 1 || fonts[0]?.status !== "loaded") return "Font failed";
  if (document.images[0]?.naturalWidth !== 16) return "Image failed";
  if ((await fetch("/missing.txt")).status !== 404) return "Missing file failed";
  if ((await fetch("/outside.txt")).status !== 404) return "Link escaped";
  if ((await fetch("/..%2Fprivate.txt")).status !== 404) return "Traversal escaped";
  return label;
}

// Exercise requests that begin after the runtime starts waiting for native input.
window.addEventListener("load", () => {
  setTimeout(async () => {
    try {
      result = await checkAssets();
    } catch (error) {
      result = String(error).slice(0, 80);
    }
  }, 150);
});
