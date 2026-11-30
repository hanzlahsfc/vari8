import assert from "node:assert/strict";
import test from "node:test";
import { seedState } from "./model.ts";
import {
  buildSearchItems,
  clientPhaseLine,
  QUICK_SEARCH_CLIENT_PAGE_LIMIT,
  QUICK_SEARCH_GROUP_LIMIT,
  resolveRecentItems,
  searchItems,
} from "./quick-search-model.ts";

const state = seedState();
const items = buildSearchItems(state);

function group(groups, id) {
  return groups.find((entry) => entry.id === id);
}

test("diacritics are ignored for matching and highlighting", () => {
  const synthetic = [
    {
      id: "synthetic-amelie",
      group: "client-pages",
      label: "Amélie Roux › Tracker",
      route: { section: "clients" },
    },
  ];
  for (const query of ["amélie", "amelie"]) {
    const results = searchItems(synthetic, query);
    assert.equal(results.length, 1);
    assert.equal(results[0].items[0].id, "synthetic-amelie");
    assert.deepEqual(results[0].items[0].ranges, [{ start: 0, end: 6 }]);
  }
});

test("client phase line mirrors the profile header", () => {
  const amara = state.clients.find((client) => client.id === "client-007");
  assert.ok(amara);
  const phase = amara.phases[0];
  assert.equal(
    clientPhaseLine(amara, phase.startDate),
    `${phase.name} · Week 1 of ${String(phase.durationWeeks)}`,
  );
});

test("'am' ranks Amara first among clients", () => {
  const clients = group(searchItems(items, "am"), "clients");
  assert.ok(clients);
  assert.equal(clients.items[0].label, "Amara Lewis");
});

test("'am' only returns clients matching on name or email local part", () => {
  const clients = group(searchItems(items, "am"), "clients");
  assert.ok(clients);
  const labels = clients.items.map((item) => item.label);
  // These seed clients only matched through the shared "@example.com"
  // domain before the keyword was limited to the local part.
  for (const excluded of ["Chloe Park", "Emma Anders", "Ethan Cole"])
    assert.ok(!labels.includes(excluded), `${excluded} matched "am"`);
});

test("'am' shows the best client's pages in profile order", () => {
  const pages = group(searchItems(items, "am"), "client-pages");
  assert.ok(pages);
  assert.deepEqual(
    pages.items.map((item) => item.label),
    [
      "Amara Lewis › Overview",
      "Amara Lewis › Timeline",
      "Amara Lewis › Tracker",
      "Amara Lewis › Plans",
      "Amara Lewis › Check-ins",
      "Amara Lewis › Notes & tasks",
      "Amara Lewis › Setup",
      "Amara Lewis › Messages",
    ],
  );
});

test("a named page still ranks first for its client", () => {
  for (const query of ["amara tracker", "tracker amara"]) {
    const pages = group(searchItems(items, query), "client-pages");
    assert.ok(pages, query);
    assert.equal(pages.items[0].label, "Amara Lewis › Tracker");
  }
});

test("client meta lines never repeat a part", () => {
  for (const client of state.clients) {
    const item = items.find(
      (entry) => entry.id === `client:${client.id}`,
    );
    if (!item?.meta) continue;
    const parts = item.meta.split(" · ").map((part) => part.toLowerCase());
    assert.equal(
      new Set(parts).size,
      parts.length,
      `${client.name}: ${item.meta}`,
    );
  }
});

test("'amara tracker' ranks Amara's Tracker page first", () => {
  const pages = group(searchItems(items, "amara tracker"), "client-pages");
  assert.ok(pages);
  assert.equal(pages.items[0].label, "Amara Lewis › Tracker");
  assert.equal(pages.items[0].route.tab, "Tracker");
});

test("a small typo still finds Amara", () => {
  const clients = group(searchItems(items, "amra"), "clients");
  assert.ok(clients);
  assert.equal(clients.items[0].label, "Amara Lewis");
});

test("every group is capped at its row limit", () => {
  const groups = searchItems(items, "a");
  assert.ok(groups.length > 0);
  for (const entry of groups) {
    const limit =
      entry.id === "client-pages"
        ? QUICK_SEARCH_CLIENT_PAGE_LIMIT
        : QUICK_SEARCH_GROUP_LIMIT;
    assert.ok(entry.items.length <= limit);
  }
  assert.equal(group(groups, "clients").items.length, QUICK_SEARCH_GROUP_LIMIT);
});

test("library entries route to their templates tab and editor", () => {
  const templates = group(searchItems(items, "carb"), "templates");
  assert.ok(templates);
  const entry = templates.items.find(
    (item) => item.route.plan === "library-demo-nutrition",
  );
  assert.ok(entry);
  assert.equal(entry.kind, "Nutrition");
  assert.deepEqual(entry.route, {
    section: "templates",
    tab: "nutrition",
    plan: "library-demo-nutrition",
  });
});

test("email is searchable without appearing in the row", () => {
  const clients = group(searchItems(items, "amara.lewis"), "clients");
  assert.ok(clients);
  assert.equal(clients.items[0].label, "Amara Lewis");
  assert.ok(!clients.items[0].meta.includes("@"));
});

test("recent ids drop missing items and keep newest first", () => {
  const groups = searchItems(items, "", [
    "missing-item",
    "client:client-007",
    "library:nutrition:library-demo-nutrition",
  ]);
  assert.equal(groups[0].id, "recent");
  assert.deepEqual(
    groups[0].items.map((item) => item.id),
    ["client:client-007", "library:nutrition:library-demo-nutrition"],
  );
});

test("recent resolution keeps at most five resolved items", () => {
  const ids = items.slice(0, 7).map((item) => item.id);
  const recent = resolveRecentItems(items, ids);
  assert.deepEqual(
    recent.map((item) => item.id),
    ids.slice(0, 5),
  );
});

test("the Competitions page is a searchable workspace page", () => {
  assert.ok(items.some((item) => item.id === "page:competitions"));
  const pages = group(searchItems(items, "competitions"), "pages");
  assert.ok(pages);
  assert.equal(pages.items[0].id, "page:competitions");
  assert.deepEqual(pages.items[0].route, { section: "competitions" });
});

test("a competition result opens its panel with date and federation", () => {
  const shows = group(searchItems(items, "rhine"), "competitions");
  assert.ok(shows);
  const show = shows.items[0];
  assert.equal(show.label, "Rhine Valley Classic");
  assert.equal(
    show.route.section,
    "competitions",
    "competition results stay in the Competitions section",
  );
  assert.ok(show.route.competition, "the panel route carries the show id");
  assert.match(show.meta ?? "", /PCA/);
  assert.match(show.meta ?? "", /\d{4}/);
});

test("federation and venue are searchable without appearing in the label", () => {
  const byFederation = group(searchItems(items, "pca"), "competitions");
  assert.ok(byFederation);
  assert.equal(byFederation.items[0].label, "Rhine Valley Classic");
  const byCity = group(searchItems(items, "koblenz"), "competitions");
  assert.ok(byCity);
  assert.equal(byCity.items[0].label, "Rhine Valley Classic");
});
