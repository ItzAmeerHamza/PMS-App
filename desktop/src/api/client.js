const API_BASE = "http://127.0.0.1:8000/api/v1";

let memoryToken = "";

export function getToken() {
  return memoryToken;
}

export function setToken(token) {
  memoryToken = token || "";
}

function throwIfNeeded(path, status, data) {
  if (status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/recover") && !path.startsWith("/auth/setup")) {
    setToken("");
    window.dispatchEvent(new Event("pharmacare-unauthorized"));
  }
  if (status === 204) return null;
  if (status >= 400) {
    const message = data?.detail || data?.message || `Request failed (${status})`;
    throw new Error(typeof message === "string" ? message : JSON.stringify(message));
  }
  return data;
}

async function request(path, options = {}) {
  const { body, form, method } = options;
  if (window.pharmacare?.request) {
    let file;
    if (form) {
      const uploaded = form.get("file");
      file = { name: uploaded.name, type: uploaded.type, bytes: await uploaded.arrayBuffer() };
    }
    const result = await window.pharmacare.request({ path, method: method || "GET", body, file });
    return throwIfNeeded(path, result.status, result.data);
  }
  const headers = { ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}) };
  if (!form) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  if (response.status === 204) return throwIfNeeded(path, 204, null);
  const data = await response.json().catch(() => ({}));
  if (data?.token) setToken(data.token);
  return throwIfNeeded(path, response.status, data);
}

export const api = {
  setupStatus: () => request("/auth/setup"),
  setup: (body) => request("/auth/setup", { method: "POST", body }),
  login: (username, password) => request("/auth/login", { method: "POST", body: { username, password } }),
  me: () => request("/auth/me"),
  logout: () => request("/auth/logout", { method: "POST" }),
  changePassword: (current_password, new_password) =>
    request("/auth/change-password", { method: "POST", body: { current_password, new_password } }),
  recover: (username, recovery_code, new_password) =>
    request("/auth/recover", { method: "POST", body: { username, recovery_code, new_password } }),
  pharmacies: () => request("/pharmacies/"),
  dashboard: (pharmacyId, dayStart) => {
    const params = new URLSearchParams({ pharmacy_id: pharmacyId });
    if (dayStart) params.set("day_start", dayStart.toISOString());
    return request(`/dashboard/?${params}`);
  },
  medicines: (pharmacyId, { search = "", lowStock = false, company = "", page, pageSize } = {}) => {
    const params = new URLSearchParams({ pharmacy_id: pharmacyId });
    if (search) params.set("search", search);
    if (company) params.set("company", company);
    if (lowStock) params.set("low_stock", "true");
    if (page) {
      params.set("page", String(page));
      params.set("page_size", String(pageSize || 25));
    }
    return request(`/inventory/medicines?${params}`);
  },
  companies: (pharmacyId) => request(`/inventory/medicines/companies?pharmacy_id=${pharmacyId}`),
  createMedicine: (body) => request("/inventory/medicines", { method: "POST", body }),
  importMedicines: (pharmacyId, file) => {
    const form = new FormData();
    form.append("file", file);
    return request(`/inventory/medicines/import?pharmacy_id=${pharmacyId}`, { method: "POST", form });
  },
  updateMedicine: (id, body) => request(`/inventory/medicines/${id}`, { method: "PUT", body }),
  deleteMedicine: (id) => request(`/inventory/medicines/${id}`, { method: "DELETE" }),
  addBatch: (medicineId, body) => request(`/inventory/medicines/${medicineId}/batches`, { method: "POST", body }),
  medicine: (id) => request(`/inventory/medicines/${id}`),
  movements: (medicineId) => request(`/inventory/medicines/${medicineId}/movements`),
  adjustBatch: (batchId, quantityDelta, reason) =>
    request(`/inventory/batches/${batchId}/adjust`, { method: "POST", body: { quantity_delta: quantityDelta, reason } }),
  patients: (pharmacyId, search = "", { page, pageSize } = {}) => {
    const params = new URLSearchParams({ pharmacy_id: pharmacyId });
    if (search) params.set("search", search);
    if (page) {
      params.set("page", String(page));
      params.set("page_size", String(pageSize || 25));
    }
    return request(`/patients/?${params}`);
  },
  patient: (id) => request(`/patients/${id}`),
  createPatient: (body) => request("/patients/", { method: "POST", body }),
  updatePatient: (id, body) => request(`/patients/${id}`, { method: "PUT", body }),
  removePatient: (id) => request(`/patients/${id}`, { method: "DELETE" }),
  prescriptions: (pharmacyId, { patientId, status, order, page, pageSize } = {}) => {
    const params = new URLSearchParams({ pharmacy_id: pharmacyId });
    if (patientId) params.set("patient_id", patientId);
    if (status) params.set("status", status);
    if (order) params.set("order", order);
    if (page) {
      params.set("page", String(page));
      params.set("page_size", String(pageSize || 25));
    }
    return request(`/prescriptions/?${params}`);
  },
  prescription: (id) => request(`/prescriptions/${id}`),
  createPrescription: (body) => request("/prescriptions/", { method: "POST", body }),
  dispense: (id) => request(`/prescriptions/${id}/dispense`, { method: "POST" }),
  cancel: (id) => request(`/prescriptions/${id}/cancel`, { method: "POST" }),
  sales: (pharmacyId, { start, end, search, status, page, pageSize } = {}) => {
    const params = new URLSearchParams({ pharmacy_id: pharmacyId });
    if (start) params.set("start", start.toISOString());
    if (end) params.set("end", end.toISOString());
    if (search) params.set("search", search);
    if (status) params.set("status", status);
    if (page) {
      params.set("page", String(page));
      params.set("page_size", String(pageSize || 25));
    }
    return request(`/billing/sales?${params}`);
  },
  sale: (id) => request(`/billing/sales/${id}`),
  createSale: (body) => request("/billing/sales", { method: "POST", body }),
  voidSale: (id, reason) => request(`/billing/sales/${id}/void`, { method: "POST", body: { reason } }),
  syncStatus: () => request("/sync/status"),
  syncDiagnostics: () => request("/sync/diagnostics"),
  activateSync: (deviceToken, cloudApiUrl) =>
    request("/sync/activate", { method: "POST", body: { device_token: deviceToken, cloud_api_url: cloudApiUrl || null } }),
  syncNow: () => request("/sync/run", { method: "POST" }),
};
