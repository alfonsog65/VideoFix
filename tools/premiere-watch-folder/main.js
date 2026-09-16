const uxp = require("uxp");
const { localFileSystem, formats } = uxp.storage;
const ppro = require("premierepro");

const STATE_FILE_NAME = "videofix-watch-state.json";
const POLL_INTERVAL_MS = 4000;
const MAX_IMPORT_ATTEMPTS = 5;

let pollTimer = null;
let tickRunning = false;
let watchedFolder = null;
let targetBinName = "";
let knownPaths = new Set();
let attemptCounts = new Map();
let cachedBin = null;

function el(id) {
  return document.getElementById(id);
}

function log(message) {
  const logEl = el("log");
  const line = document.createElement("div");
  const time = new Date().toLocaleTimeString();
  line.textContent = `[${time}] ${message}`;
  logEl.prepend(line);
}

function setStatus(text) {
  el("status").textContent = text;
}

async function loadState() {
  try {
    const dataFolder = await localFileSystem.getDataFolder();
    const entries = await dataFolder.getEntries();
    const stateEntry = entries.find((e) => e.isFile && e.name === STATE_FILE_NAME);
    if (!stateEntry) return null;
    const text = await stateEntry.read({ format: formats.utf8 });
    return JSON.parse(text);
  } catch (err) {
    log(`Aviso: no se pudo leer el estado guardado (${err.message}).`);
    return null;
  }
}

async function saveState() {
  try {
    const dataFolder = await localFileSystem.getDataFolder();
    const file = await dataFolder.createFile(STATE_FILE_NAME, { overwrite: true });
    const payload = {
      folder: watchedFolder.nativePath,
      bin: targetBinName,
      known: Array.from(knownPaths),
    };
    await file.write(JSON.stringify(payload), { format: formats.utf8 });
  } catch (err) {
    log(`Aviso: no se pudo guardar el estado (${err.message}).`);
  }
}

async function resolveFolder(path) {
  const url = "file:" + path;
  return localFileSystem.getEntryWithUrl(url);
}

async function ensureBin(project, binName) {
  let rootItem = await project.getRootItem();
  let items = await rootItem.getItems();
  let existing = items.find((item) => item.name === binName && ppro.FolderItem.cast(item));
  if (existing) return ppro.FolderItem.cast(existing);

  await project.lockedAccess(async () => {
    await project.executeTransaction((compoundAction) => {
      const createBinAction = rootItem.createBinAction(binName, false);
      compoundAction.addAction(createBinAction);
    }, "VideoFix: crear bin");
  });

  rootItem = await project.getRootItem();
  items = await rootItem.getItems();
  existing = items.find((item) => item.name === binName && ppro.FolderItem.cast(item));
  if (!existing) throw new Error(`No se pudo crear ni encontrar el bin "${binName}"`);
  return ppro.FolderItem.cast(existing);
}

function matchesExtension(name, extensions) {
  const dot = name.lastIndexOf(".");
  if (dot === -1) return false;
  const ext = name.slice(dot + 1).toLowerCase();
  return extensions.has(ext);
}

function parseExtensions() {
  return new Set(
    el("extensions")
      .value.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

async function tick() {
  if (tickRunning) return;
  tickRunning = true;
  try {
    const project = await ppro.Project.getActiveProject();
    if (!project) {
      setStatus("Vigilando (sin proyecto abierto)");
      return;
    }

    if (!cachedBin) {
      cachedBin = await ensureBin(project, targetBinName);
    }

    const extensions = parseExtensions();
    const entries = await watchedFolder.getEntries();
    const candidates = entries.filter(
      (e) => e.isFile && matchesExtension(e.name, extensions) && !knownPaths.has(e.nativePath)
    );

    for (const entry of candidates) {
      const attempts = (attemptCounts.get(entry.nativePath) || 0) + 1;
      attemptCounts.set(entry.nativePath, attempts);
      try {
        const ok = await project.importFiles([entry.nativePath], true, cachedBin, false);
        if (ok) {
          knownPaths.add(entry.nativePath);
          attemptCounts.delete(entry.nativePath);
          log(`Importado: ${entry.name}`);
        } else if (attempts >= MAX_IMPORT_ATTEMPTS) {
          knownPaths.add(entry.nativePath);
          log(`No se pudo importar ${entry.name} tras ${attempts} intentos. Se deja de reintentar.`);
        } else {
          log(`Premiere rechazó ${entry.name} (intento ${attempts}), se reintentará.`);
        }
      } catch (err) {
        if (attempts >= MAX_IMPORT_ATTEMPTS) {
          knownPaths.add(entry.nativePath);
          log(`Error al importar ${entry.name}: ${err.message}. Se deja de reintentar.`);
        } else {
          log(`Error al importar ${entry.name} (intento ${attempts}): ${err.message}`);
        }
      }
    }

    if (candidates.length > 0) await saveState();
    setStatus(`Vigilando "${watchedFolder.nativePath}"`);
  } catch (err) {
    log(`Error en la vigilancia: ${err.message}`);
  } finally {
    tickRunning = false;
  }
}

async function start() {
  const folderPath = el("folder-path").value.trim();
  const binName = el("bin-name").value.trim();
  const importExisting = el("import-existing").checked;

  if (!folderPath || !binName) {
    log("Indica carpeta y bin antes de iniciar.");
    return;
  }

  try {
    watchedFolder = await resolveFolder(folderPath);
  } catch (err) {
    log(`No se pudo abrir la carpeta "${folderPath}": ${err.message}`);
    return;
  }

  targetBinName = binName;
  cachedBin = null;
  attemptCounts = new Map();

  const savedState = await loadState();
  if (savedState && savedState.folder === watchedFolder.nativePath && savedState.bin === targetBinName) {
    knownPaths = new Set(savedState.known);
    log("Retomando vigilancia con el estado guardado.");
  } else {
    knownPaths = new Set();
    if (!importExisting) {
      const extensions = parseExtensions();
      const entries = await watchedFolder.getEntries();
      entries.filter((e) => e.isFile && matchesExtension(e.name, extensions)).forEach((e) => knownPaths.add(e.nativePath));
      log(`Se ignoran los ${knownPaths.size} archivos ya existentes; solo se importarán los nuevos.`);
    }
    await saveState();
  }

  el("start-btn").disabled = true;
  el("stop-btn").disabled = false;
  el("folder-path").disabled = true;
  el("bin-name").disabled = true;
  el("extensions").disabled = true;
  el("import-existing").disabled = true;

  setStatus(`Vigilando "${watchedFolder.nativePath}"`);
  log(`Vigilancia iniciada sobre "${watchedFolder.nativePath}" -> bin "${targetBinName}".`);

  await tick();
  pollTimer = setInterval(tick, POLL_INTERVAL_MS);
}

function stop() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;

  el("start-btn").disabled = false;
  el("stop-btn").disabled = true;
  el("folder-path").disabled = false;
  el("bin-name").disabled = false;
  el("extensions").disabled = false;
  el("import-existing").disabled = false;

  setStatus("Detenido");
  log("Vigilancia detenida.");
}

el("choose-folder").addEventListener("click", async () => {
  try {
    const folder = await localFileSystem.getFolder();
    if (folder) el("folder-path").value = folder.nativePath;
  } catch (err) {
    log(`No se pudo elegir carpeta: ${err.message}`);
  }
});

el("start-btn").addEventListener("click", () => {
  start().catch((err) => log(`Error al iniciar: ${err.message}`));
});

el("stop-btn").addEventListener("click", stop);
