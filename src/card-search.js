const SEARCH_ENDPOINT = "https://api.scryfall.com/cards/search";

/** Convert a Scryfall printing into the small, stable shape the app stores. */
export function normalizeCard(card) {
  const firstFace = card.card_faces?.[0];
  return {
    id: card.id,
    oracleId: card.oracle_id ?? null,
    name: card.name,
    setCode: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    typeLine: card.type_line ?? firstFace?.type_line ?? "",
    manaCost: card.mana_cost ?? firstFace?.mana_cost ?? "",
    imageUrl: card.image_uris?.normal ?? card.image_uris?.large ?? firstFace?.image_uris?.normal ?? null,
    scryfallUri: card.scryfall_uri,
  };
}

/**
 * Search Scryfall's card catalog. The caller should debounce keystrokes; this
 * function makes one request per call and returns normalized printing results.
 */
export async function searchCards(query) {
  const q = String(query ?? "").trim();
  if (!q) return [];

  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("q", q);
  url.searchParams.set("order", "name");
  url.searchParams.set("unique", "prints");

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  // Scryfall uses 404 for a valid search with no matching cards.
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`Card search failed (${response.status}). Please try again.`);
  }

  const body = await response.json();
  return (body.data ?? []).map(normalizeCard);
}
