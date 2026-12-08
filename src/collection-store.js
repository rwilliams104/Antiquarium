const STORAGE_KEY = "mtg-digital-collection-v1";
const listeners = new Set();
let memoryCollection = readStorage();

function readStorage() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return [];
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((entry) => entry?.card?.id && Number.isInteger(entry.quantity) && entry.quantity > 0);
  } catch {
    // Keep the collection usable in browsers where storage is unavailable.
    return [];
  }
}

function persist() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(memoryCollection));
  } catch {
    // Private browsing or quota restrictions should not break in-session use.
  }
  const snapshot = getCollection();
  listeners.forEach((callback) => callback(snapshot));
}

/** Return a copy of collection rows; each row is { card, quantity }. */
export function getCollection() {
  return memoryCollection.map((entry) => ({ ...entry, card: { ...entry.card } }));
}

/** Add one copy of a card printing, identified by Scryfall printing ID. */
export function addCard(card) {
  if (!card?.id) throw new TypeError("A card printing ID is required.");
  const existing = memoryCollection.find((entry) => entry.card.id === card.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    memoryCollection.push({ card: { ...card }, quantity: 1 });
  }
  persist();
  return getCollection();
}

/** Remove one copy; the row disappears when its quantity reaches zero. */
export function removeCard(id) {
  const index = memoryCollection.findIndex((entry) => entry.card.id === id);
  if (index === -1) return getCollection();
  const entry = memoryCollection[index];
  entry.quantity -= 1;
  if (entry.quantity <= 0) memoryCollection.splice(index, 1);
  persist();
  return getCollection();
}

/** Update price metadata for saved printings without changing quantity or identity. */
export function updateCardMetadata(updates) {
  const allowed = new Set(["usdPrice", "usdFoilPrice", "priceUpdatedAt"]);
  let changed = false;
  for (const update of updates ?? []) {
    const entry = memoryCollection.find((item) => item.card.id === update?.id);
    if (!entry) continue;
    let entryChanged = false;
    for (const key of allowed) {
      if (Object.hasOwn(update.fields ?? {}, key) && entry.card[key] !== update.fields[key]) {
        entry.card[key] = update.fields[key];
        entryChanged = true;
      }
    }
    changed ||= entryChanged;
  }
  if (changed) persist();
  return getCollection();
}

/** Subscribe to collection changes. Returns an unsubscribe function. */
export function subscribe(callback) {
  if (typeof callback !== "function") throw new TypeError("Listener must be a function.");
  listeners.add(callback);
  return () => listeners.delete(callback);
}
