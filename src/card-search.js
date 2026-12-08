const SEARCH_ENDPOINT = "https://api.scryfall.com/cards/search";
const PRICE_CACHE_KEY = "antiquarium-card-prices-v1";
const PRICE_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

function readPriceCache() {
  try {
    const cache = JSON.parse(globalThis.localStorage?.getItem(PRICE_CACHE_KEY) || "{}");
    return cache && typeof cache === "object" ? cache : {};
  } catch {
    return {};
  }
}

function writePriceCache(cache) {
  try {
    globalThis.localStorage?.setItem(PRICE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Price caching is optional; the app can still show the latest fetched value.
  }
}

function priceFields(card) {
  return {
    usdPrice: card.prices?.usd ?? null,
    usdFoilPrice: card.prices?.usd_foil ?? null,
    priceUpdatedAt: Date.now(),
  };
}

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
    ...priceFields(card),
  };
}

/**
 * Fill missing or older printing prices from Scryfall's card endpoint. Its
 * USD price field is TCGplayer-sourced and follows Scryfall's daily refresh.
 * Results are cached in this browser for 24 hours to avoid repeated requests.
 */
export async function refreshCardPrices(cards) {
  const cache = readPriceCache();
  const now = Date.now();
  const output = [];
  let cacheChanged = false;

  for (const original of cards) {
    const card = { ...original };
    const cached = cache[card.id];
    if (cached && Number.isFinite(cached.checkedAt) && now - cached.checkedAt < PRICE_CACHE_MAX_AGE) {
      Object.assign(card, cached.fields);
      output.push(card);
      continue;
    }
    if (Number.isFinite(card.priceUpdatedAt) && now - card.priceUpdatedAt < PRICE_CACHE_MAX_AGE) {
      cache[card.id] = {
        checkedAt: card.priceUpdatedAt,
        fields: { usdPrice: card.usdPrice ?? null, usdFoilPrice: card.usdFoilPrice ?? null, priceUpdatedAt: card.priceUpdatedAt },
      };
      cacheChanged = true;
      output.push(card);
      continue;
    }
    if (!card.id) {
      output.push(card);
      continue;
    }

    try {
      const response = await fetch(`https://api.scryfall.com/cards/${encodeURIComponent(card.id)}`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Price lookup failed (${response.status}).`);
      const data = await response.json();
      const fields = priceFields(data);
      Object.assign(card, fields);
      cache[card.id] = { checkedAt: now, fields };
      cacheChanged = true;
    } catch {
      // Keep the last known price when offline or when Scryfall is unavailable.
      if (cached?.fields) Object.assign(card, cached.fields);
      else {
        const fields = {
          usdPrice: card.usdPrice ?? null,
          usdFoilPrice: card.usdFoilPrice ?? null,
          priceUpdatedAt: card.priceUpdatedAt ?? now,
        };
        cache[card.id] = { checkedAt: now, fields };
        cacheChanged = true;
      }
    }
    output.push(card);
  }

  if (cacheChanged) writePriceCache(cache);
  return output;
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
