import { currentPhase } from "./athlete/timeline";
import {
  type CoachClient,
  type CoachState,
  formatDate,
  type Route,
  type Section,
} from "./model";
import { localToday } from "./targets/model";

export const QUICK_SEARCH_RECENT_KEY = "coach-quick-search-recent";
export const QUICK_SEARCH_GROUP_LIMIT = 6;
export const QUICK_SEARCH_CLIENT_PAGE_LIMIT = 8;
export const QUICK_SEARCH_RECENT_LIMIT = 5;

export type QuickSearchGroupId =
  | "clients"
  | "client-pages"
  | "templates"
  | "competitions"
  | "pages";

export type QuickSearchItem = {
  id: string;
  group: QuickSearchGroupId;
  label: string;
  meta?: string;
  /** Searchable only; never rendered as a second line. */
  keywords?: string[];
  /** Shared neutral pill copy, e.g. "Training". */
  kind?: string;
  clientId?: string;
  /** Profile-order index for client pages; used as the tie-break. */
  order?: number;
  route: Route;
};

export type QuickSearchRange = { start: number; end: number };

export type QuickSearchResult = QuickSearchItem & {
  ranges: QuickSearchRange[];
};

export type QuickSearchResultGroup = {
  id: QuickSearchGroupId | "recent";
  title: string;
  items: QuickSearchResult[];
};

const GROUP_TITLES: Record<QuickSearchGroupId, string> = {
  clients: "Clients",
  "client-pages": "Client pages",
  templates: "Templates",
  competitions: "Competitions",
  pages: "Pages",
};

const GROUP_ORDER: QuickSearchGroupId[] = [
  "clients",
  "client-pages",
  "templates",
  "competitions",
  "pages",
];

const CLIENT_TABS: { label: string; tab?: string }[] = [
  { label: "Overview" },
  { label: "Timeline", tab: "Timeline" },
  { label: "Tracker", tab: "Tracker" },
  { label: "Plans", tab: "Plans" },
  { label: "Check-ins", tab: "Check-ins" },
  { label: "Notes & tasks", tab: "Notes & tasks" },
  { label: "Setup", tab: "Setup" },
];

const PAGES: { section: Section; label: string }[] = [
  { section: "clients", label: "Clients" },
  { section: "templates", label: "Templates" },
  { section: "check-ins", label: "Check-ins" },
  { section: "competitions", label: "Competitions" },
  { section: "messages", label: "Messages" },
  { section: "notes", label: "Notes & to-dos" },
];

const LIBRARY_KINDS = [
  { kind: "training", label: "Training" },
  { kind: "nutrition", label: "Nutrition" },
  { kind: "supplements", label: "Supplements" },
] as const;

/** Joins meta parts, dropping empty and case-insensitively repeated parts. */
function joinMetaParts(parts: (string | undefined)[]) {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const part of parts) {
    const text = part?.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(text);
  }
  return kept.join(" · ");
}

/** The same phase/week line the client profile header shows. */
export function clientPhaseLine(
  client: CoachClient,
  today: string = localToday(),
) {
  const phase = currentPhase(client.phases, today);
  if (phase)
    return joinMetaParts([
      phase.name,
      `Week ${String(phase.week)} of ${String(phase.weeks)}`,
    ]);
  return joinMetaParts([
    client.label,
    client.phase,
    `Week ${String(client.week)}`,
  ]);
}

export function buildSearchItems(state: CoachState): QuickSearchItem[] {
  const items: QuickSearchItem[] = [];
  for (const client of state.clients) {
    if (client.archived) continue;
    items.push({
      id: `client:${client.id}`,
      group: "clients",
      label: client.name,
      meta: clientPhaseLine(client),
      keywords: [
        // Only the email local part — the shared "@example.com" domain
        // would otherwise make every client match "am", "ex", etc.
        ...(client.email ? [client.email.split("@")[0] ?? ""] : []),
        client.label,
        client.phase,
        `Week ${client.week}`,
      ],
      clientId: client.id,
      route: { section: "clients", client: client.id },
    });
    CLIENT_TABS.forEach((tab, order) => {
      const route: Route = { section: "clients", client: client.id };
      if (tab.tab) route.tab = tab.tab;
      items.push({
        id: `client-page:${client.id}:${tab.tab ?? "Overview"}`,
        group: "client-pages",
        label: `${client.name} › ${tab.label}`,
        keywords: [client.name, tab.label],
        clientId: client.id,
        order,
        route,
      });
    });
    items.push({
      id: `client-page:${client.id}:Messages`,
      group: "client-pages",
      label: `${client.name} › Messages`,
      keywords: [client.name, "Messages"],
      clientId: client.id,
      order: CLIENT_TABS.length,
      route: { section: "messages", client: client.id },
    });
  }
  for (const template of state.templates) {
    items.push({
      id: `template:${template.id}`,
      group: "templates",
      label: template.name,
      keywords: [template.description, "Client setup", "Template"],
      kind: "Client setup",
      route: { section: "templates", editor: template.id },
    });
  }
  for (const libraryKind of LIBRARY_KINDS) {
    const entries = state.library?.[libraryKind.kind] ?? [];
    for (const entry of entries) {
      items.push({
        id: `library:${libraryKind.kind}:${entry.id}`,
        group: "templates",
        label: entry.name,
        keywords: [entry.description, libraryKind.label, "Template"],
        kind: libraryKind.label,
        route: {
          section: "templates",
          tab: libraryKind.kind,
          plan: entry.id,
        },
      });
    }
  }
  for (const competition of state.competitions ?? []) {
    items.push({
      id: `competition:${competition.id}`,
      group: "competitions",
      label: competition.name,
      meta: [
        formatDate(competition.date, { year: "numeric" }),
        competition.federation,
      ]
        .filter(Boolean)
        .join(" · "),
      keywords: [
        competition.federation,
        competition.venue,
        competition.city,
        "Competition",
        "Show",
        competition.date,
      ].filter((keyword): keyword is string => Boolean(keyword)),
      route: { section: "competitions", competition: competition.id },
    });
  }
  for (const page of PAGES) {
    items.push({
      id: `page:${page.section}`,
      group: "pages",
      label: page.label,
      keywords: ["Workspace", "Page"],
      route: { section: page.section },
    });
  }
  return items;
}

/** Newest first, silently dropping ids that no longer resolve. */
export function resolveRecentItems(
  items: QuickSearchItem[],
  ids: string[],
): QuickSearchItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const resolved: QuickSearchItem[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const item = byId.get(id);
    if (!item) continue;
    seen.add(id);
    resolved.push(item);
    if (resolved.length >= QUICK_SEARCH_RECENT_LIMIT) break;
  }
  return resolved;
}

type IndexedText = { text: string; map: number[] };

/** Lowercase and strip diacritics while keeping a map back to the original. */
function indexedText(value: string): IndexedText {
  let text = "";
  const map: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const normalized = value[index]
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "");
    text += normalized;
    for (let offset = 0; offset < normalized.length; offset += 1)
      map.push(index);
  }
  return { text, map };
}

function normalize(value: string) {
  return indexedText(value).text;
}

function tokensFor(query: string) {
  return query.trim().split(/\s+/).map(normalize).filter(Boolean);
}

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

function isWordCharacter(character: string | undefined) {
  return !!character && WORD_CHARACTER.test(character);
}

type TokenMatch = {
  /** 0 label prefix, 1 word start, 2 substring, 3 one edit, 4 subsequence. */
  score: number;
  ranges: QuickSearchRange[];
};

function range(start: number, end: number): QuickSearchRange {
  return { start, end };
}

function isWithinOneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let left = 0;
  let right = 0;
  let edits = 0;
  while (left < a.length && right < b.length) {
    if (a[left] === b[right]) {
      left += 1;
      right += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) left += 1;
    else if (b.length > a.length) right += 1;
    else {
      left += 1;
      right += 1;
    }
  }
  if (left < a.length || right < b.length) edits += 1;
  return edits <= 1;
}

function subsequencePositions(token: string, word: string) {
  const positions: number[] = [];
  let tokenIndex = 0;
  for (let index = 0; index < word.length; index += 1) {
    if (word[index] !== token[tokenIndex]) continue;
    positions.push(index);
    tokenIndex += 1;
    if (tokenIndex >= token.length) return positions;
  }
  return undefined;
}

function scoreTokenInText(token: string, text: string): TokenMatch | undefined {
  if (!token || !text) return undefined;
  if (text.startsWith(token))
    return { score: 0, ranges: [range(0, token.length)] };
  let index = text.indexOf(token);
  while (index !== -1) {
    if (index === 0 || !isWordCharacter(text[index - 1]))
      return { score: 1, ranges: [range(index, index + token.length)] };
    index = text.indexOf(token, index + 1);
  }
  index = text.indexOf(token);
  if (index !== -1)
    return { score: 2, ranges: [range(index, index + token.length)] };
  // Fuzzy fallbacks are too noisy for one- and two-letter queries.
  if (token.length < 3) return undefined;

  const words = /[\p{L}\p{N}]+/gu;
  let editMatch: TokenMatch | undefined;
  let subsequenceMatch: TokenMatch | undefined;
  for (const match of text.matchAll(words)) {
    const word = match[0];
    const start = match.index ?? 0;
    if (token.length >= 4 && !editMatch && isWithinOneEdit(token, word))
      editMatch = { score: 3, ranges: [range(start, start + word.length)] };
    if (!subsequenceMatch) {
      const positions = subsequencePositions(token, word);
      if (positions) {
        subsequenceMatch = {
          score: 4,
          ranges: positions.map((position) =>
            range(start + position, start + position + 1),
          ),
        };
      }
    }
    if (editMatch) break;
  }
  return editMatch ?? subsequenceMatch;
}

function originalRanges(
  index: IndexedText,
  match: TokenMatch,
): QuickSearchRange[] {
  const ranges: QuickSearchRange[] = [];
  for (const item of match.ranges) {
    const start = index.map[item.start];
    const end = index.map[item.end - 1];
    if (start === undefined || end === undefined) continue;
    ranges.push(range(start, end + 1));
  }
  return ranges;
}

export function mergeRanges(ranges: QuickSearchRange[]): QuickSearchRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: QuickSearchRange[] = [];
  for (const item of sorted) {
    const previous = merged.at(-1);
    if (previous && item.start <= previous.end)
      previous.end = Math.max(previous.end, item.end);
    else merged.push({ ...item });
  }
  return merged;
}

const KEYWORD_PENALTY = 3;

type ScoredItem = {
  item: QuickSearchItem;
  score: number;
  ranges: QuickSearchRange[];
};

function scoreItem(
  item: QuickSearchItem,
  tokens: string[],
): ScoredItem | undefined {
  let score = 0;
  const ranges: QuickSearchRange[] = [];
  const label = indexedText(item.label);
  for (const token of tokens) {
    const labelMatch = scoreTokenInText(token, label.text);
    let best = labelMatch?.score;
    for (const keyword of item.keywords ?? []) {
      const keywordMatch = scoreTokenInText(token, normalize(keyword));
      if (
        keywordMatch &&
        (best === undefined || keywordMatch.score + KEYWORD_PENALTY < best)
      )
        best = keywordMatch.score + KEYWORD_PENALTY;
    }
    if (best === undefined) return undefined;
    score += best;
    if (labelMatch) ranges.push(...originalRanges(label, labelMatch));
  }
  return { item, score, ranges: mergeRanges(ranges) };
}

function groupResults(scored: ScoredItem[]): QuickSearchResultGroup[] {
  const groups: QuickSearchResultGroup[] = [];
  for (const id of GROUP_ORDER) {
    const items = scored
      .filter((entry) => entry.item.group === id)
      .sort(
        (a, b) =>
          a.score - b.score ||
          // Client pages keep profile order when scores tie so the tabs
          // read like the profile instead of alphabetically.
          (id === "client-pages"
            ? (a.item.order ?? 0) - (b.item.order ?? 0)
            : a.item.label.localeCompare(b.item.label, "en", {
                sensitivity: "base",
              })) ||
          a.item.id.localeCompare(b.item.id),
      )
      .slice(
        0,
        id === "client-pages"
          ? QUICK_SEARCH_CLIENT_PAGE_LIMIT
          : QUICK_SEARCH_GROUP_LIMIT,
      )
      .map((entry) => ({ ...entry.item, ranges: entry.ranges }));
    if (items.length) groups.push({ id, title: GROUP_TITLES[id], items });
  }
  return groups;
}

export function searchItems(
  items: QuickSearchItem[],
  query: string,
  recentIds: string[] = [],
): QuickSearchResultGroup[] {
  const tokens = tokensFor(query);
  if (!tokens.length) {
    const groups: QuickSearchResultGroup[] = [];
    const recent = resolveRecentItems(items, recentIds);
    if (recent.length)
      groups.push({
        id: "recent",
        title: "Recent",
        items: recent.map((item) => ({ ...item, ranges: [] })),
      });
    const pages = items
      .filter((item) => item.group === "pages")
      .map((item) => ({ ...item, ranges: [] }));
    if (pages.length)
      groups.push({ id: "pages", title: "Pages", items: pages });
    return groups;
  }

  // Client pages only make sense when a client name is referenced by the
  // query, and they belong to the best-matching client only. The client
  // item itself may not satisfy every token ("amara tracker"), so the best
  // client is ranked on how well its own label matches.
  let bestClientId: string | undefined;
  let bestMatched = 0;
  let bestSum = Infinity;
  let bestLabel = "";
  for (const item of items) {
    if (item.group !== "clients" || !item.clientId) continue;
    const label = normalize(item.label);
    let matched = 0;
    let sum = 0;
    for (const token of tokens) {
      const match = scoreTokenInText(token, label);
      if (!match) continue;
      matched += 1;
      sum += match.score;
    }
    if (!matched) continue;
    if (
      matched > bestMatched ||
      (matched === bestMatched && sum < bestSum) ||
      (matched === bestMatched &&
        sum === bestSum &&
        item.label.localeCompare(bestLabel, "en", { sensitivity: "base" }) < 0)
    ) {
      bestMatched = matched;
      bestSum = sum;
      bestLabel = item.label;
      bestClientId = item.clientId;
    }
  }

  const scored: ScoredItem[] = [];
  for (const item of items) {
    if (item.group === "client-pages" && item.clientId !== bestClientId)
      continue;
    const result = scoreItem(item, tokens);
    if (result) scored.push(result);
  }
  return groupResults(scored);
}
