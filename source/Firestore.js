// Gmail Expenses: Firestore access through its REST API, signed with the
// script's own OAuth token. The project's ID is FIREBASE_PROJECT_ID in
// Script Properties.
// author: @victormarcias

const FIRESTORE_URL = "https://firestore.googleapis.com/v1/";

// Most writes Firestore takes in one commit
const COMMIT_SIZE = 500;

// The resource name of the database's documents
function documentsRoot() {
  const project = PropertiesService.getScriptProperties()
    .getProperty("FIREBASE_PROJECT_ID");
  if (!project) {
    throw new Error("Missing FIREBASE_PROJECT_ID in Script Properties.");
  }
  return `projects/${project}/databases/(default)/documents`;
}

// POSTs `body` to a Firestore URL path and returns the parsed answer. Any
// status other than 200 throws.
function firestorePost(path, body) {
  const response = UrlFetchApp.fetch(FIRESTORE_URL + path, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` },
    payload: JSON.stringify(body),
    muteHttpExceptions: true,
  });
  const code = response.getResponseCode();
  if (code !== 200) {
    throw new Error(`Firestore ${code}: ${response.getContentText()}`);
  }
  return JSON.parse(response.getContentText());
}

// Writes whole documents, replacing any with the same ID. `documents` are
// `{ path, data }`, with `path` relative to the database's documents.
function saveDocuments(documents) {
  const root = documentsRoot();
  for (let i = 0; i < documents.length; i += COMMIT_SIZE) {
    const writes = documents.slice(i, i + COMMIT_SIZE)
      .map(({ path, data }) => ({
        update: { name: `${root}/${path}`, fields: toFields(data) },
      }));
    firestorePost(`${root}:commit`, { writes });
  }
}

// The data of the document at `path`, or null if there is none
function getDocument(path) {
  const root = documentsRoot();
  const [answer] = firestorePost(`${root}:batchGet`, { documents: [`${root}/${path}`] });
  return answer.found ? fromFields(answer.found.fields) : null;
}

// The documents of a collection whose `field` compares to `value` with `op`
// (a Firestore operator, such as EQUAL), each as its data plus its `id`
function findDocuments(collection, field, op, value) {
  const answer = firestorePost(`${documentsRoot()}:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: {
        fieldFilter: {
          field: { fieldPath: field },
          op,
          value: toValue(value),
        },
      },
    },
  });
  // A query with no results answers one entry without a document
  return answer.filter((entry) => entry.document)
    .map(({ document }) => ({
      ...fromFields(document.fields),
      id: document.name.split("/").pop(),
    }));
}

// A JavaScript value in Firestore's typed JSON. Numbers are always doubles,
// since every number stored is an amount.
function toValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  // Dates made by another script context fail instanceof
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return { timestampValue: value.toISOString() };
  }
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toValue) } };
  }
  return { mapValue: { fields: toFields(value) } };
}

function toFields(data) {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, toValue(value)]),
  );
}

// The JavaScript value of a Firestore typed value
function fromValue(value) {
  if ("timestampValue" in value) return new Date(value.timestampValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("integerValue" in value) return Number(value.integerValue);
  if ("stringValue" in value) return value.stringValue;
  if ("arrayValue" in value) {
    return (value.arrayValue.values || []).map(fromValue);
  }
  if ("mapValue" in value) return fromFields(value.mapValue.fields);
  return null;
}

function fromFields(fields) {
  return Object.fromEntries(Object.entries(fields || {})
    .map(([key, value]) => [key, fromValue(value)]));
}
