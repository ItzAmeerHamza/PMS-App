// Word search for the prescription form and the billing counter.
// A typed word must match the start of a name, salt, company, or code,
// or be a small misspelling of that word. Letters buried in the middle of
// another word are not a match.

const FIELDS = [
  ["name", 0],
  ["sku", 2],
  ["salt", 4],
  ["generic_name", 4],
  ["manufacturer", 6],
  ["strength", 8],
];

function normalize(value) {
  return (value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function words(value) {
  return normalize(value).split(/\s+/).filter(Boolean);
}

function editDistance(left, right) {
  if (Math.abs(left.length - right.length) > 2) return 99;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = i - 1;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + cost);
      previous = saved;
    }
  }
  return row[right.length];
}

function typoLimit(length) {
  if (length >= 7) return 2;
  if (length >= 4) return 1;
  return 0;
}

function wordScore(queryWord, fieldWord) {
  if (fieldWord === queryWord) return 0;
  if (queryWord.length >= 2 && fieldWord.startsWith(queryWord)) return 1;
  const limit = typoLimit(queryWord.length);
  if (!limit || Math.abs(fieldWord.length - queryWord.length) > limit) return null;
  const distance = editDistance(queryWord, fieldWord);
  return distance <= limit ? 3 + distance : null;
}

function scoreRecord(record, queryWords, fields) {
  const prepared = fields.map(([key, weight]) => ({ weight, tokens: words(record[key]) }));
  let total = 0;
  for (const queryWord of queryWords) {
    let best = null;
    for (const field of prepared) {
      for (const token of field.tokens) {
        const score = wordScore(queryWord, token);
        if (score === null) continue;
        const ranked = field.weight + score;
        if (best === null || ranked < best) best = ranked;
      }
    }
    if (best === null) return null;
    total += best;
  }
  return total;
}

function recordName(record) {
  if (record.name) return record.name;
  return `${record.first_name || ""} ${record.last_name || ""}`.trim();
}

export function rankByWords(records, query, fields) {
  const queryWords = words(query);
  if (!queryWords.length) return [];
  return records
    .map((record) => ({ record, score: scoreRecord(record, queryWords, fields) }))
    .filter((row) => row.score !== null)
    .sort((a, b) => a.score - b.score || recordName(a.record).localeCompare(recordName(b.record)))
    .map((row) => row.record);
}

export function suggestionsFor(medicines, query) {
  return rankByWords(medicines, query, FIELDS).slice(0, 8);
}

const PATIENT_FIELDS = [
  ["first_name", 0],
  ["last_name", 0],
  ["phone", 2],
];

export function suggestionsForPatients(patients, query) {
  if (!words(query).length) return patients;
  return rankByWords(patients, query, PATIENT_FIELDS);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function Highlight({ text, query }) {
  const value = text || "";
  const parts = words(query).filter((word) => word.length >= 2);
  if (!parts.length) return value;
  const pattern = new RegExp(`(${parts.map(escapeRegExp).join("|")})`, "ig");
  const bits = value.split(pattern);
  return bits.map((bit, index) =>
    parts.some((part) => bit.toLowerCase() === part) ? <mark key={index}>{bit}</mark> : bit,
  );
}

export function findByBarcode(medicines, code) {
  const needle = code.trim();
  if (!needle) return null;
  return medicines.find((medicine) => medicine.barcode && medicine.barcode === needle) || null;
}
