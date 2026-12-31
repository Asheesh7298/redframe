type Note = { title: string; body: string };
const storageKey = "notes.v1";
const search = document.querySelector<HTMLInputElement>("#search")!;
const title = document.querySelector<HTMLInputElement>("#title")!;
const body = document.querySelector("textarea")!;
const add = document.querySelector<HTMLButtonElement>("#new")!;
const remove = document.querySelector<HTMLButtonElement>("#delete")!;
const list = document.querySelector("nav")!;
const statusLine = document.querySelector("#status")!;
const count = document.querySelector("#count")!;
const footer = document.querySelector("footer")!;
let notes: Note[] = [];
let current: Note | undefined;
let confirming = false;
let saved = true;

function refresh() {
  const query = search.value.trim().toLowerCase();
  const matches = notes.filter(note => (note.title + "\n" + note.body).toLowerCase().includes(query));
  count.textContent = query ? `RESULTS (${matches.length})` : `ALL NOTES (${notes.length})`;
  list.textContent = "";
  for (const note of matches) {
    const row = document.createElement("button");
    row.textContent = note.title.trim() || "Untitled";
    row.setAttribute("aria-current", String(current === note));
    const excerpt = document.createElement("small");
    excerpt.textContent = note.body.trim().slice(0, 64) || "Empty note";
    row.appendChild(excerpt);
    row.onclick = () => {
      search.value = "";
      select(note);
    };
    list.appendChild(row);
  }
  if (query && !matches.length) list.textContent = "No matching notes";
  body.placeholder = current ? "Start writing here..." : "Choose + New to start your first note.";
  remove.textContent = confirming ? "Confirm delete" : "Delete";
  remove.disabled = title.disabled = body.disabled = !current;
  statusLine.textContent = !saved ? "Save failed. Keep this window open." :
    !current ? "Create a note with Ctrl+N" : "Saved locally";
  const words = body.value.match(/\S+/g)?.length ?? 0;
  footer.textContent = current ? `${words} ${words === 1 ? "word" : "words"}  /  ${body.value.length} characters` : "";
  const label = query ? `${matches.length} results` : current?.title.trim() || (current ? "Untitled" : "No notes");
  document.title = `${label.slice(0, 48)} - Notes${saved ? "" : " (unsaved)"}`;
  window.desktop?.setTitle(document.title);
}

function select(note?: Note) {
  confirming = false;
  current = note;
  title.value = note?.title ?? "";
  body.value = note?.body ?? "";
  refresh();
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(notes));
    saved = true;
  } catch {
    saved = false;
  }
  confirming = false;
  refresh();
}

function create() {
  search.value = "";
  const note = { title: "", body: "" };
  notes.unshift(note);
  select(note);
  save();
  title.focus();
}

function start() {
  const raw = localStorage.getItem(storageKey);
  const data: unknown = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(data) || !data.every(note =>
    typeof note?.title === "string" && typeof note?.body === "string")) {
    throw new Error("Invalid notes");
  }
  notes = data;
  select(notes[0]);
  add.onclick = create;
  search.oninput = () => {
    confirming = false;
    refresh();
  };
  title.oninput = body.oninput = () => {
    if (!current) return;
    current.title = title.value;
    current.body = body.value;
    save();
  };
  remove.onclick = () => {
    if (!current) return;
    if (!confirming) {
      confirming = true;
      refresh();
      return;
    }
    notes.splice(notes.indexOf(current), 1);
    search.value = "";
    select(notes[0]);
    save();
  };
  document.addEventListener("keydown", event => {
    if (!event.ctrlKey || !["n", "k"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "n") create();
    else search.focus();
  });
}

try {
  start();
} catch {
  add.disabled = remove.disabled = search.disabled = title.disabled = body.disabled = true;
  statusLine.textContent = "Cannot read notes. Storage left unchanged.";
  document.title = "Cannot read notes - Notes";
}
