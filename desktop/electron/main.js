const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { installLocalApi } = require("./localApi");
const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const isDev = !app.isPackaged;

let backend = null;
let runtime = { apiBase: "http://127.0.0.1:8000/api/v1", launchSecret: "" };

function backendExecutable() {
  const name = process.platform === "win32" ? "pharmacare-backend.exe" : "pharmacare-backend";
  return path.join(process.resourcesPath, "backend", name);
}

function waitForReady(child, readyFile, stderrText) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    let settled = false;
    const timer = setInterval(() => {
      try {
        const port = Number(fs.readFileSync(readyFile, "utf8").trim());
        if (port > 0) finish(null, port);
      } catch {
        // The file appears when the service has chosen its port.
      }
    }, 100);
    const timeout = setTimeout(() => finish(new Error("The local service did not report a port")), 20000);

    function finish(error, port) {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(port);
    }

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(/PHARMACARE_READY port=(\d+)/);
      if (match) finish(null, Number(match[1]));
    });
    child.once("exit", (code) => {
      try {
        const port = Number(fs.readFileSync(readyFile, "utf8").trim());
        if (port > 0) {
          finish(null, port);
          return;
        }
      } catch {
        // The service stopped without writing a port.
      }
      const failedToStart = code === 4294967295 || code === -1;
      const hint = failedToStart
        ? " The shop program could not start. This installer needs Windows 10 or Windows 11, 32-bit or 64-bit."
        : "";
      const detail = stderrText().trim();
      finish(new Error(`The local service stopped before it was ready (${code}).${hint}${detail ? ` ${detail.slice(-400)}` : ""}`));
    });
  });
}

function waitForHealth(port, secret) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    function attempt() {
      const req = http.get(
        {
          host: "127.0.0.1",
          port,
          path: "/health",
          headers: { "X-Pharmacare-Launch": secret },
        },
        (res) => {
          res.resume();
          if (res.statusCode === 200) resolve();
          else if (Date.now() - started > 20000) reject(new Error("The local service did not become healthy"));
          else setTimeout(attempt, 200);
        },
      );
      req.on("error", () => {
        if (Date.now() - started > 20000) reject(new Error("The local service did not become healthy"));
        else setTimeout(attempt, 200);
      });
    }
    attempt();
  });
}

async function startBackend() {
  const secret = crypto.randomBytes(32).toString("hex");
  const executable = backendExecutable();
  const readyFile = path.join(app.getPath("temp"), `pharmacare-ready-${process.pid}.txt`);
  try {
    fs.unlinkSync(readyFile);
  } catch {
    // No leftover file from an earlier launch.
  }
  const stderrChunks = [];
  const child = spawn(executable, [], {
    cwd: path.dirname(executable),
    env: {
      ...process.env,
      PHARMACARE_ENV: "production",
      PHARMACARE_HOST: "127.0.0.1",
      PHARMACARE_PORT: "0",
      PHARMACARE_LAUNCH_SECRET: secret,
      PHARMACARE_READY_FILE: readyFile,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  backend = child;
  child.stderr.on("data", (chunk) => {
    stderrChunks.push(chunk.toString());
    if (stderrChunks.length > 30) stderrChunks.shift();
  });
  const port = await waitForReady(child, readyFile, () => stderrChunks.join(""));
  await waitForHealth(port, secret);
  runtime = { apiBase: `http://127.0.0.1:${port}/api/v1`, launchSecret: secret };
}

function stopBackend() {
  if (!backend) return;
  const child = backend;
  backend = null;
  child.kill();
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    title: "Shouabay Homepathic",
    icon: path.join(__dirname, "schwabe-app-icon.png"),
    backgroundColor: "#eef3f1",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    win.loadURL("http://127.0.0.1:5173");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

ipcMain.on("pharmacare:config", (event) => {
  event.returnValue = runtime;
});

installLocalApi(ipcMain, () => runtime);

ipcMain.handle("pharmacare:print", async (event) => {
  const contents = event.sender;
  let printers = [];
  try {
    printers = typeof contents.getPrintersAsync === "function" ? await contents.getPrintersAsync() : contents.getPrinters();
  } catch {
    return { ok: false, error: "The printer did not accept this page" };
  }
  const printer = printers.find((item) => item.isDefault) || printers[0];
  if (!printer) {
    return { ok: false, error: "No printer is attached" };
  }
  return new Promise((resolve) => {
    contents.print(
      {
        silent: true,
        printBackground: true,
        deviceName: printer.name,
        copies: 1,
        pageSize: "A4",
      },
      (success, failureReason) => {
        if (success) {
          resolve({ ok: true, printer: printer.displayName || printer.name });
          return;
        }
        resolve({ ok: false, error: failureReason || "The printer did not accept this page" });
      },
    );
  });
});

app.whenReady().then(async () => {
  if (process.platform === "darwin" && app.dock) {
    app.dock.setIcon(path.join(__dirname, "schwabe-app-icon.png"));
  }
  if (!isDev) {
    try {
      await startBackend();
    } catch (error) {
      dialog.showErrorBox("Pharmacy Manager", error.message || "The local service did not start.");
      app.quit();
      return;
    }
  }
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  if (app.isPackaged || process.platform !== "darwin") app.quit();
});
