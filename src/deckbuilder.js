import { refreshCardPrices } from './card-search.js';

const STORAGE_KEY = 'antiquarium.deck.v1';
const form = document.querySelector('#deck-search-form');
const queryInput = document.querySelector('#deck-query');
const formatSelect = document.querySelector('#deck-format');
const searchStatus = document.querySelector('#deck-search-status');
const searchResults = document.querySelector('#deck-search-results');
const deckList = document.querySelector('#deck-list');
const deckCount = document.querySelector('#deck-count');
const validation = document.querySelector('#deck-validation');
let deck = loadDeck();
let searchSequence = 0;

function loadDeck() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(stored) ? stored.filter((entry) => entry?.card?.id && Number.isInteger(entry.quantity) && entry.quantity > 0) : [];
  } catch {
    return [];
  }
}

function saveDeck() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(deck));
}

function cardFromApi(card) {
  const face = card.card_faces?.[0];
  return {
    id: card.id,
    oracleId: card.oracle_id || card.id,
    name: card.name,
    setCode: card.set,
    setName: card.set_name,
    collectorNumber: card.collector_number,
    typeLine: card.type_line || face?.type_line || '',
    legalities: card.legalities || {},
    prices: card.prices || {},
    usdPrice: card.prices?.usd ?? null,
    usdFoilPrice: card.prices?.usd_foil ?? null,
    priceUpdatedAt: Date.now(),
  };
}

function labelFor(card) {
  return `${card.setName || card.setCode || 'Unknown set'}${card.collectorNumber ? ` · #${card.collectorNumber}` : ''}`;
}

function basicLand(card) {
  return /\b(basic|snow-covered)\b/i.test(card.typeLine || '');
}

function addCard(card) {
  const existing = deck.find((entry) => entry.card.id === card.id);
  if (existing) existing.quantity += 1;
  else deck.push({ card, quantity: 1 });
  saveDeck();
  renderDeck();
}

function copyLimit(format, entries, oracleId) {
  if (format === 'commander') return 1;
  const matching = entries.find((entry) => entry.card.oracleId === oracleId);
  if (!matching) return 4;
  if (matching.card.legalities?.[format] === 'restricted') return 1;
  return 4;
}

function validateDeck() {
  const format = formatSelect.value;
  const total = deck.reduce((sum, entry) => sum + entry.quantity, 0);
  const problems = [];

  for (const entry of deck) {
    const { card, quantity } = entry;
    const legality = card.legalities?.[format];
    if (legality === 'banned' || legality === 'not_legal') {
      problems.push(`${card.name} is ${legality === 'banned' ? 'banned' : 'not legal'} in ${formatSelect.selectedOptions[0].text}.`);
    } else if (!legality) {
      problems.push(`Legality data is unavailable for ${card.name}.`);
    }
    if (legality === 'restricted' && quantity > 1) {
      problems.push(`${card.name} is restricted to one copy in ${formatSelect.selectedOptions[0].text}.`);
    }
  }

  const byOracle = new Map();
  for (const entry of deck) {
    const id = entry.card.oracleId || entry.card.id;
    byOracle.set(id, (byOracle.get(id) || 0) + entry.quantity);
  }
  for (const [oracleId, quantity] of byOracle) {
    const entries = deck.filter((entry) => (entry.card.oracleId || entry.card.id) === oracleId);
    const card = entries[0].card;
    if (format === 'commander' && !basicLand(card) && quantity > 1) {
      problems.push(`${card.name} exceeds the Commander singleton limit.`);
    } else if (format !== 'commander' && !basicLand(card) && quantity > copyLimit(format, deck, oracleId)) {
      problems.push(`${card.name} exceeds the four-copy limit.`);
    }
  }

  if (total > 0 && format === 'commander' && total !== 100) {
    problems.push(`Commander decks must contain exactly 100 cards; this deck has ${total}.`);
  } else if (total > 0 && format !== 'commander' && total < 60) {
    problems.push(`Constructed decks need at least 60 cards; this deck has ${total}.`);
  }
  return problems;
}

function renderDeck() {
  deckList.replaceChildren();
  const total = deck.reduce((sum, entry) => sum + entry.quantity, 0);
  deckCount.textContent = `${total} ${total === 1 ? 'card' : 'cards'}`;
  const issues = validateDeck();
  validation.replaceChildren();
  const summary = document.createElement('span');
  summary.className = issues.length ? 'issue' : 'ok';
  summary.textContent = total === 0 ? 'Choose a format and add cards to see compatibility.' : issues.length ? `${issues.length} compatibility issue${issues.length === 1 ? '' : 's'} found` : `No compatibility issues found for ${formatSelect.selectedOptions[0].text}.`;
  validation.append(summary);
  if (issues.length) {
    const list = document.createElement('ul');
    for (const issue of issues) {
      const item = document.createElement('li');
      item.textContent = issue;
      list.append(item);
    }
    validation.append(list);
  }
  if (!deck.length) {
    const empty = document.createElement('div');
    empty.className = 'deck-empty';
    empty.textContent = 'Your deck is empty. Search above to add cards.';
    deckList.append(empty);
    return;
  }
  for (const entry of deck) {
    const row = document.createElement('article');
    row.className = 'deck-card';
    const info = document.createElement('div');
    info.className = 'deck-card-info';
    const name = document.createElement('div');
    name.className = 'deck-card-name';
    name.textContent = entry.card.name;
    const meta = document.createElement('div');
    meta.className = 'deck-card-meta';
    meta.textContent = labelFor(entry.card);
    info.append(name, meta);
    const price = document.createElement('span');
    price.className = 'deck-price';
    price.textContent = entry.card.usdPrice ? `$${entry.card.usdPrice} · TCGplayer market` : 'Price unavailable';
    info.append(price);
    const controls = document.createElement('div');
    controls.className = 'deck-card-controls';
    const quantity = document.createElement('span');
    quantity.className = 'deck-qty';
    quantity.textContent = `×${entry.quantity}`;
    const remove = document.createElement('button');
    remove.className = 'deck-remove';
    remove.type = 'button';
    remove.textContent = '−';
    remove.setAttribute('aria-label', `Remove one ${entry.card.name}`);
    remove.addEventListener('click', () => {
      entry.quantity -= 1;
      if (entry.quantity <= 0) deck = deck.filter((candidate) => candidate !== entry);
      saveDeck();
      renderDeck();
    });
    controls.append(quantity, remove);
    row.append(info, controls);
    deckList.append(row);
  }
}

async function refreshSavedDeckPrices() {
  if (!deck.length) return;
  const refreshed = await refreshCardPrices(deck.map(({ card }) => ({
    ...card,
    usdPrice: card.usdPrice ?? card.prices?.usd ?? null,
    usdFoilPrice: card.usdFoilPrice ?? card.prices?.usd_foil ?? null,
  })));
  const byId = new Map(refreshed.map((card) => [card.id, card]));
  let changed = false;
  for (const entry of deck) {
    const updated = byId.get(entry.card.id);
    if (!updated) continue;
    entry.card = {
      ...entry.card,
      usdPrice: updated.usdPrice ?? null,
      usdFoilPrice: updated.usdFoilPrice ?? null,
      priceUpdatedAt: updated.priceUpdatedAt ?? Date.now(),
      prices: { ...entry.card.prices, usd: updated.usdPrice ?? null, usd_foil: updated.usdFoilPrice ?? null },
    };
    changed = true;
  }
  if (changed) {
    saveDeck();
    renderDeck();
  }
}

async function searchCards(query) {
  const run = ++searchSequence;
  if (!query.trim()) {
    searchResults.replaceChildren();
    searchStatus.textContent = 'Search for cards to add to your deck.';
    return;
  }
  searchStatus.textContent = 'Searching the card catalog…';
  try {
    const url = new URL('https://api.scryfall.com/cards/search');
    url.searchParams.set('q', query.trim());
    url.searchParams.set('unique', 'prints');
    url.searchParams.set('order', 'name');
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (run !== searchSequence) return;
    if (response.status === 404) {
      searchResults.replaceChildren();
      searchStatus.textContent = 'No cards found. Try a different search.';
      return;
    }
    if (!response.ok) throw new Error(`Card search failed (${response.status}).`);
    const body = await response.json();
    if (run !== searchSequence) return;
    const cards = (body.data || []).map(cardFromApi);
    searchResults.replaceChildren();
    for (const card of cards) {
      const result = document.createElement('article');
      result.className = 'deck-result';
      const name = document.createElement('div');
      name.className = 'deck-result-name';
      name.textContent = card.name;
      const meta = document.createElement('div');
      meta.className = 'deck-card-meta';
      meta.textContent = labelFor(card);
      const price = document.createElement('div');
      price.className = 'deck-price';
      price.textContent = card.prices.usd ? `$${card.prices.usd} · TCGplayer market` : 'Price unavailable';
      const add = document.createElement('button');
      add.className = 'deck-add';
      add.type = 'button';
      add.textContent = '+ Add';
      add.addEventListener('click', () => addCard(card));
      result.append(name, meta, price, add);
      searchResults.append(result);
    }
    searchStatus.textContent = cards.length ? `${cards.length} printing${cards.length === 1 ? '' : 's'} found` : 'No cards found.';
  } catch (error) {
    if (run !== searchSequence) return;
    searchResults.replaceChildren();
    searchStatus.textContent = error?.message || 'Search could not be completed. Please try again.';
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  searchCards(queryInput.value);
});
formatSelect.addEventListener('change', renderDeck);
renderDeck();
refreshSavedDeckPrices();
