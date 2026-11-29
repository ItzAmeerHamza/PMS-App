const http = require("http");

function installLocalApi(ipcMain, getRuntime) {
  let sessionToken = "";

  function callApi({ path, method, headers, body }) {
    const runtime = getRuntime();
    const base = new URL(runtime.apiBase);
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: base.port || 8000,
          path: `${base.pathname}${path}`,
          method: method || "GET",
          headers,
        },
        (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => {
            const text = Buffer.concat(chunks).toString("utf8");
            let data = null;
            if (text) {
              try {
                data = JSON.parse(text);
              } catch {
                data = { detail: text };
              }
            }
            resolve({ status: res.statusCode, data });
          });
        },
      );
      req.on("error", reject);
      if (body) req.write(body);
      req.end();
    });
  }

  ipcMain.handle("pharmacare:request", async (_event, payload) => {
    const runtime = getRuntime();
    const headers = { Accept: "application/json" };
    if (runtime.launchSecret) headers["X-Pharmacare-Launch"] = runtime.launchSecret;
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
    let body;
    if (payload.file) {
      const boundary = `----pharmacare${Date.now()}`;
      const file = payload.file;
      const bytes = Buffer.from(file.bytes);
      body = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name || "medicines.csv"}"\r\nContent-Type: ${file.type || "text/csv"}\r\n\r\n`,
        ),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      headers["Content-Type"] = `multipart/form-data; boundary=${boundary}`;
      headers["Content-Length"] = body.length;
    } else if (payload.body !== undefined) {
      body = JSON.stringify(payload.body);
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(body);
    }
    const result = await callApi({ path: payload.path, method: payload.method, headers, body });
    const path = payload.path || "";
    if (result.status === 401) sessionToken = "";
    if (path === "/auth/logout") sessionToken = "";
    if (result.status < 400 && result.data && result.data.token && ["/auth/login", "/auth/setup", "/auth/recover", "/auth/change-password"].includes(path.split("?")[0])) {
      sessionToken = result.data.token;
      delete result.data.token;
    }
    return result;
  });
}

module.exports = { installLocalApi };
