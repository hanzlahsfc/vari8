import assert from "node:assert/strict";
import test from "node:test";
import { seedState } from "./model.ts";
import {
  activateTab,
  clampSplitForWidth,
  closeNeighbourRoute,
  closeTab,
  DEFAULT_SPLIT,
  focusPane,
  MAX_SPLIT,
  mergePanes,
  MIN_SPLIT,
  moveTab,
  openBeside,
  openInPlace,
  openNewTab,
  paneActiveRoute,
  sameRoute,
  sanitizeLayout,
  setSplit,
  splitBounds,
  splitTwoTabs,
  splitWithTab,
  tabIcon,
  tabTitle,
} from "./workspace-layout.ts";

const state = seedState();
const amara = { section: "clients", client: "client-007" };
const amaraTracker = {
  section: "clients",
  client: "client-007",
  tab: "Tracker",
};
const amaraMessages = { section: "messages", client: "client-007" };
const clientsPage = { section: "clients" };
const messagesPage = { section: "messages" };
const templatesPage = { section: "templates" };

function pane(id, entries, activeIndex = 0) {
  const tabs = entries.map(([tabId, route]) => ({ id: tabId, route }));
  return { id, tabs, activeTabId: tabs[activeIndex].id };
}

function layout(panes, focusedPaneId = panes[0].id, split = 0.5) {
  return { version: 1, panes, focusedPaneId, split };
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

test("sameRoute treats missing and undefined keys as equal", () => {
  assert.equal(sameRoute(amara, { ...amara, tab: undefined }), true);
  assert.equal(sameRoute(amara, amaraTracker), false);
  assert.equal(sameRoute(amaraTracker, amaraTracker), true);
  assert.equal(sameRoute(messagesPage, clientsPage), false);
});

test("openInPlace replaces only the active tab's route", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ], 1),
  ]);
  const next = openInPlace(before, "left", amaraMessages);
  assert.deepEqual(next.panes[0].tabs[0], before.panes[0].tabs[0]);
  assert.deepEqual(next.panes[0].tabs[1].route, amaraMessages);
  assert.equal(next.panes[0].tabs[1].id, "b");
  assert.equal(next.panes[0].activeTabId, "b");
  assert.equal(next.focusedPaneId, "left");
  assert.equal(next.panes.length, 1);
});

test("openInPlace ignores an unknown pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.deepEqual(openInPlace(before, "missing", messagesPage), before);
});

test("openNewTab inserts after the active tab and activates it", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", amaraTracker],
    ], 1),
  ]);
  const next = openNewTab(before, "left", amaraMessages);
  const tabs = next.panes[0].tabs;
  assert.equal(tabs.length, 4);
  assert.deepEqual(tabs.map((tab) => tab.id).slice(0, 2), ["a", "b"]);
  assert.equal(tabs[3].id, "c");
  assert.deepEqual(tabs[2].route, amaraMessages);
  assert.equal(next.panes[0].activeTabId, tabs[2].id);
  assert.equal(next.focusedPaneId, "left");
});

test("openNewTab activates an identical route instead of duplicating it", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ]),
  ]);
  const next = openNewTab(before, "left", {
    section: "clients",
    client: "client-007",
    tab: undefined,
  });
  assert.equal(next.panes[0].tabs.length, 2);
  assert.equal(next.panes[0].activeTabId, "b");
  assert.equal(next.focusedPaneId, "left");
});

test("openNewTab only dedupes inside the target pane", () => {
  const before = layout(
    [
      pane("left", [["a", clientsPage]]),
      pane("right", [["b", amara]]),
    ],
    "right",
  );
  const next = openNewTab(before, "left", amara);
  assert.equal(next.panes[0].tabs.length, 2);
  assert.equal(next.panes[1].tabs.length, 1);
});

test("openNewTab ignores an unknown pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.deepEqual(openNewTab(before, "missing", messagesPage), before);
});

test("openBeside creates a second pane on the right and focuses it", () => {
  const before = layout([pane("left", [["a", clientsPage]])], "left", 0.62);
  const next = openBeside(before, amara);
  assert.equal(next.version, 1);
  assert.equal(next.panes.length, 2);
  assert.deepEqual(next.panes[0], before.panes[0]);
  assert.equal(next.panes[1].tabs.length, 1);
  assert.deepEqual(next.panes[1].tabs[0].route, amara);
  assert.equal(next.panes[1].activeTabId, next.panes[1].tabs[0].id);
  assert.equal(next.focusedPaneId, next.panes[1].id);
  assert.equal(next.split, 0.62);
  assert.notEqual(next.panes[1].id, "left");
  assert.notEqual(next.panes[1].tabs[0].id, "a");
});

test("openBeside opens in the pane that is not focused", () => {
  const before = layout(
    [
      pane("left", [["a", clientsPage]]),
      pane("right", [["b", messagesPage]]),
    ],
    "right",
  );
  const next = openBeside(before, amaraMessages);
  assert.equal(next.panes.length, 2);
  assert.equal(next.panes[0].tabs.length, 2);
  assert.equal(next.panes[1].tabs.length, 1);
  assert.deepEqual(next.panes[0].tabs[1].route, amaraMessages);
  assert.equal(next.focusedPaneId, "left");
});

test("openBeside activates a route already open in the other pane", () => {
  const before = layout(
    [
      pane("left", [["a", clientsPage]]),
      pane("right", [["b", amara]]),
    ],
    "left",
  );
  const next = openBeside(before, { ...amara });
  assert.equal(next.panes.length, 2);
  assert.equal(next.panes[1].tabs.length, 1);
  assert.equal(next.panes[1].activeTabId, "b");
  assert.equal(next.focusedPaneId, "right");
});

test("activateTab switches the active tab and focuses its pane", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ]),
  ]);
  const next = activateTab(before, "left", "b");
  assert.equal(next.panes[0].activeTabId, "b");
  assert.equal(next.focusedPaneId, "left");
});

test("activateTab ignores an unknown tab or pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.deepEqual(activateTab(before, "left", "missing"), before);
  assert.deepEqual(activateTab(before, "missing", "a"), before);
});

test("paneActiveRoute resolves the active tab route", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ], 1),
  ]);
  assert.deepEqual(paneActiveRoute(before, "left"), amara);
  assert.equal(paneActiveRoute(before, "missing"), null);
});

test("closeNeighbourRoute prefers right, then left, then the other pane", () => {
  const single = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ], 1),
  ]);
  assert.deepEqual(closeNeighbourRoute(single, "left", "b"), templatesPage);
  assert.deepEqual(closeNeighbourRoute(single, "left", "c"), amara);
  assert.equal(closeNeighbourRoute(single, "left", "a"), amara);
  assert.equal(closeNeighbourRoute(single, "left", "missing"), null);

  const split = layout(
    [
      pane("left", [["a", amara]]),
      pane("right", [["b", amaraMessages]]),
    ],
    "right",
  );
  assert.deepEqual(closeNeighbourRoute(split, "left", "a"), amaraMessages);
  assert.equal(
    closeNeighbourRoute(layout([pane("left", [["a", amara]])]), "left", "a"),
    null,
  );
});

test("splitBounds keeps a pixel minimum inside the model range", () => {
  assert.deepEqual(splitBounds(1600, 528), {
    min: 528 / 1588,
    max: 1 - 528 / 1588,
  });
  const narrow = splitBounds(1000, 528);
  assert.equal(narrow.min, 0.5);
  assert.equal(narrow.max, 0.5);
  assert.deepEqual(splitBounds(0, 528), { min: MIN_SPLIT, max: MAX_SPLIT });
  assert.deepEqual(splitBounds(Number.NaN, 528), {
    min: MIN_SPLIT,
    max: MAX_SPLIT,
  });
});

test("clampSplitForWidth applies both divider limits", () => {
  assert.equal(clampSplitForWidth(0.1, 1600, 528), 528 / 1588);
  assert.equal(clampSplitForWidth(0.9, 1600, 528), 1 - 528 / 1588);
  assert.equal(clampSplitForWidth(0.5, 1600, 528), 0.5);
  assert.equal(clampSplitForWidth(Number.NaN, 1600, 528), DEFAULT_SPLIT);
  assert.equal(clampSplitForWidth(0.5, 1000, 528), 0.5);
});

test("focusPane moves focus and ignores unknown panes", () => {
  const before = layout([
    pane("left", [["a", amara]]),
    pane("right", [["b", messagesPage]]),
  ]);
  assert.equal(focusPane(before, "right").focusedPaneId, "right");
  assert.deepEqual(focusPane(before, "missing"), before);
});

test("closeTab activates the right neighbour", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ], 1),
  ]);
  const next = closeTab(before, "left", "b");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a", "c"]);
  assert.equal(next.panes[0].activeTabId, "c");
});

test("closeTab falls back to the left neighbour", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ], 2),
  ]);
  const next = closeTab(before, "left", "c");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a", "b"]);
  assert.equal(next.panes[0].activeTabId, "b");
});

test("closeTab keeps the active tab when closing another tab", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ], 1),
  ]);
  const next = closeTab(before, "left", "a");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["b", "c"]);
  assert.equal(next.panes[0].activeTabId, "b");
});

test("closeTab refuses to close the last tab of the only pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.equal(closeTab(before, "left", "a"), before);
});

test("closeTab removes an emptied pane and focuses the other", () => {
  const before = layout(
    [
      pane("left", [["a", amara]]),
      pane("right", [["b", messagesPage]]),
    ],
    "right",
  );
  const next = closeTab(before, "right", "b");
  assert.equal(next.panes.length, 1);
  assert.equal(next.panes[0].id, "left");
  assert.equal(next.focusedPaneId, "left");
});

test("closeTab keeps both panes when the closed pane still has tabs", () => {
  const before = layout(
    [
      pane("left", [
        ["a", amara],
        ["b", clientsPage],
      ], 1),
      pane("right", [["c", messagesPage]]),
    ],
    "right",
  );
  const next = closeTab(before, "left", "b");
  assert.equal(next.panes.length, 2);
  assert.equal(next.focusedPaneId, "right");
});

test("closeTab ignores an unknown tab or pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.deepEqual(closeTab(before, "left", "missing"), before);
  assert.deepEqual(closeTab(before, "missing", "a"), before);
});

test("moveTab reorders within a pane and activates the tab", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ]),
  ]);
  const next = moveTab(before, "c", "left", 0);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["c", "a", "b"]);
  assert.equal(next.panes[0].activeTabId, "c");
  assert.equal(next.focusedPaneId, "left");
  assert.equal(next.panes.length, 1);
});

test("moveTab clamps a reorder index past the end", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ]),
  ]);
  const next = moveTab(before, "a", "left", 99);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["b", "c", "a"]);
});

test("moveTab moves a tab between panes", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ]),
    pane("right", [["c", messagesPage]]),
  ]);
  const next = moveTab(before, "a", "right", 1);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["b"]);
  assert.equal(next.panes[0].activeTabId, "b");
  assert.deepEqual(next.panes[1].tabs.map((tab) => tab.id), ["c", "a"]);
  assert.equal(next.panes[1].activeTabId, "a");
  assert.equal(next.focusedPaneId, "right");
});

test("moveTab removes an emptied source pane", () => {
  const before = layout([
    pane("left", [["a", amara]]),
    pane("right", [["b", messagesPage]]),
  ]);
  const next = moveTab(before, "a", "right", 0);
  assert.equal(next.panes.length, 1);
  assert.equal(next.panes[0].id, "right");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a", "b"]);
  assert.equal(next.panes[0].activeTabId, "a");
  assert.equal(next.focusedPaneId, "right");
});

test("moveTab creates the split with new-right", () => {
  const before = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ]),
  ]);
  const next = moveTab(before, "b", "new-right", 0);
  assert.equal(next.panes.length, 2);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a"]);
  assert.deepEqual(next.panes[1].tabs.map((tab) => tab.id), ["b"]);
  assert.equal(next.panes[1].activeTabId, "b");
  assert.equal(next.focusedPaneId, next.panes[1].id);
  assert.notEqual(next.panes[1].id, "left");
});

test("moveTab treats new-right as the other pane when split", () => {
  const before = layout([
    pane("left", [
      ["a", amara],
      ["b", clientsPage],
    ]),
    pane("right", [["c", messagesPage]]),
  ]);
  const next = moveTab(before, "a", "new-right", 0);
  assert.equal(next.panes.length, 2);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["b"]);
  assert.deepEqual(next.panes[1].tabs.map((tab) => tab.id), ["a", "c"]);
  assert.equal(next.focusedPaneId, "right");
});

test("moveTab ignores unknown tabs and targets", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.deepEqual(moveTab(before, "missing", "left", 0), before);
  assert.deepEqual(moveTab(before, "a", "missing", 0), before);
});

test("splitWithTab moves a tab into a new right pane and keeps focus left", () => {
  const before = layout(
    [
      pane("left", [
        ["a", clientsPage],
        ["b", amara],
        ["c", templatesPage],
      ], 1),
    ],
    "left",
    0.62,
  );
  const next = splitWithTab(before, "c");
  assert.equal(next.panes.length, 2);
  assert.equal(next.panes[0].id, "left");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a", "b"]);
  assert.equal(next.panes[0].activeTabId, "b");
  assert.deepEqual(next.panes[1].tabs.map((tab) => tab.id), ["c"]);
  assert.equal(next.panes[1].activeTabId, "c");
  assert.equal(next.focusedPaneId, "left");
  assert.equal(next.split, 0.62);
  assert.notEqual(next.panes[1].id, "left");
});

test("splitWithTab refuses the active tab, the only tab and a two-pane layout", () => {
  const two = layout(
    [
      pane("left", [
        ["a", clientsPage],
        ["b", amara],
      ], 1),
    ],
  );
  assert.equal(splitWithTab(two, "b"), two);
  assert.equal(splitWithTab(two, "missing"), two);
  const single = layout([pane("left", [["a", amara]])]);
  assert.equal(splitWithTab(single, "a"), single);
  const split = layout([
    pane("left", [
      ["a", amara],
      ["b", clientsPage],
    ]),
    pane("right", [["c", messagesPage]]),
  ]);
  assert.equal(splitWithTab(split, "b"), split);
});

test("splitTwoTabs keeps the active tab left and moves the other tab", () => {
  const firstActive = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ], 0),
  ]);
  const first = splitTwoTabs(firstActive);
  assert.equal(first.panes.length, 2);
  assert.deepEqual(first.panes[0].tabs.map((tab) => tab.id), ["a"]);
  assert.equal(first.panes[0].activeTabId, "a");
  assert.deepEqual(first.panes[1].tabs.map((tab) => tab.id), ["b"]);
  assert.equal(first.focusedPaneId, "left");

  const secondActive = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
    ], 1),
  ]);
  const second = splitTwoTabs(secondActive);
  assert.deepEqual(second.panes[0].tabs.map((tab) => tab.id), ["b"]);
  assert.equal(second.panes[0].activeTabId, "b");
  assert.deepEqual(second.panes[1].tabs.map((tab) => tab.id), ["a"]);
  assert.equal(second.focusedPaneId, "left");

  const single = layout([pane("left", [["a", amara]])]);
  assert.equal(splitTwoTabs(single), single);
  const three = layout([
    pane("left", [
      ["a", clientsPage],
      ["b", amara],
      ["c", templatesPage],
    ]),
  ]);
  assert.equal(splitTwoTabs(three), three);
});

test("mergePanes appends the right tabs after the left ones", () => {
  const before = layout(
    [
      pane("left", [
        ["a", clientsPage],
        ["b", amara],
      ]),
      pane("right", [["c", messagesPage], ["d", templatesPage]], 1),
    ],
    "left",
    0.35,
  );
  const next = mergePanes(before);
  assert.equal(next.panes.length, 1);
  assert.equal(next.panes[0].id, "left");
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), [
    "a",
    "b",
    "c",
    "d",
  ]);
  assert.equal(next.panes[0].activeTabId, "a");
  assert.equal(next.focusedPaneId, "left");
  assert.equal(next.split, 0.35);
});

test("mergePanes keeps the focused right pane's active tab", () => {
  const before = layout(
    [
      pane("left", [["a", clientsPage]]),
      pane("right", [["c", messagesPage], ["d", templatesPage]], 1),
    ],
    "right",
  );
  const next = mergePanes(before);
  assert.deepEqual(next.panes[0].tabs.map((tab) => tab.id), ["a", "c", "d"]);
  assert.equal(next.panes[0].activeTabId, "d");
  assert.equal(next.focusedPaneId, "left");
});

test("mergePanes ignores a single pane", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.equal(mergePanes(before), before);
});

test("setSplit clamps the divider to its allowed range", () => {
  const before = layout([pane("left", [["a", amara]])]);
  assert.equal(setSplit(before, 0.1).split, MIN_SPLIT);
  assert.equal(setSplit(before, 0.9).split, MAX_SPLIT);
  assert.equal(setSplit(before, 0.42).split, 0.42);
  assert.equal(setSplit(before, Number.NaN).split, DEFAULT_SPLIT);
  assert.deepEqual(setSplit(before, 0.3).panes, before.panes);
});

test("sanitizeLayout rebuilds garbage as a single fallback pane", () => {
  const garbage = [
    null,
    undefined,
    "nope",
    [],
    {},
    { version: 2, panes: [] },
    { version: 1, panes: [] },
    { version: 1, panes: "nope" },
    { version: 1, panes: [{ id: "p", tabs: [] }] },
    { version: 1, panes: [1, 2, 3] },
  ];
  for (const value of garbage) {
    const next = sanitizeLayout(value, amaraTracker);
    assert.equal(next.version, 1);
    assert.equal(next.panes.length, 1);
    assert.equal(next.panes[0].tabs.length, 1);
    assert.deepEqual(next.panes[0].tabs[0].route, amaraTracker);
    assert.equal(next.panes[0].activeTabId, next.panes[0].tabs[0].id);
    assert.equal(next.focusedPaneId, next.panes[0].id);
    assert.equal(next.split, DEFAULT_SPLIT);
  }
});

test("sanitizeLayout keeps a valid persisted layout", () => {
  const value = layout(
    [
      pane("left", [
        ["a", clientsPage],
        ["b", amara],
      ], 1),
      pane("right", [["c", amaraMessages]]),
    ],
    "right",
    0.35,
  );
  assert.deepEqual(sanitizeLayout(value, clientsPage), value);
});

test("sanitizeLayout maps an unknown or missing section to clients", () => {
  for (const route of [
    { section: "unknown", client: "client-007" },
    { client: "client-007" },
    "nope",
    null,
  ]) {
    const value = layout(
      [pane("left", [["a", route]])],
      "left",
      0.5,
    );
    assert.deepEqual(
      sanitizeLayout(value, amara).panes[0].tabs[0].route,
      clientsPage,
    );
  }
});

test("sanitizeLayout repairs active tab, focus and split", () => {
  const value = {
    version: 1,
    panes: [{ id: "p", tabs: [{ id: "t", route: amara }], activeTabId: "x" }],
    focusedPaneId: "x",
    split: 0.95,
  };
  const next = sanitizeLayout(value, clientsPage);
  assert.equal(next.panes[0].activeTabId, "t");
  assert.equal(next.focusedPaneId, "p");
  assert.equal(next.split, MAX_SPLIT);
});

test("sanitizeLayout drops invalid route fields", () => {
  const value = layout([
    pane("left", [
      [
        "a",
        { section: "clients", client: 7, tab: "Tracker", plan: "" },
      ],
    ]),
  ]);
  assert.deepEqual(sanitizeLayout(value, amara).panes[0].tabs[0].route, {
    section: "clients",
    tab: "Tracker",
  });
});

test("tabTitle names client pages", () => {
  assert.equal(tabTitle(amara, state), "Amara Lewis");
  assert.equal(tabTitle(amaraTracker, state), "Amara Lewis · Tracker");
});

test("tabTitle names plan workspaces", () => {
  const expected = {
    nutrition: "Amara Lewis · Meal plan",
    training: "Amara Lewis · Training",
    supplements: "Amara Lewis · Supplements",
    setup: "Amara Lewis · Client setup",
  };
  for (const [plan, title] of Object.entries(expected))
    assert.equal(
      tabTitle({ section: "clients", client: "client-007", plan }, state),
      title,
    );
});

test("tabTitle uses the section label for a missing client", () => {
  assert.equal(
    tabTitle({ section: "clients", client: "missing" }, state),
    "Clients",
  );
  assert.equal(
    tabTitle(
      { section: "clients", client: "missing", plan: "nutrition" },
      state,
    ),
    "Clients",
  );
});

test("tabTitle names message threads", () => {
  assert.equal(tabTitle(amaraMessages, state), "Messages · Amara Lewis");
  assert.equal(tabTitle(messagesPage, state), "Messages");
  assert.equal(
    tabTitle({ section: "messages", client: "missing" }, state),
    "Messages",
  );
});

test("tabTitle names template editors and library entries", () => {
  assert.equal(
    tabTitle({ section: "templates", editor: "strength" }, state),
    "Strength & balance",
  );
  const entries = [
    ["training", "library-demo-training", "Lower body block"],
    ["nutrition", "library-demo-nutrition", "Carb cycle · High/Medium/Low"],
    ["supplements", "library-demo-supplements", "Contest prep stack"],
  ];
  for (const [tab, plan, title] of entries)
    assert.equal(
      tabTitle({ section: "templates", tab, plan }, state),
      title,
    );
});

test("tabTitle falls back to the section label for missing templates", () => {
  assert.equal(
    tabTitle({ section: "templates", editor: "missing" }, state),
    "Templates",
  );
  assert.equal(
    tabTitle(
      { section: "templates", tab: "nutrition", plan: "missing" },
      state,
    ),
    "Templates",
  );
  assert.equal(tabTitle(templatesPage, state), "Templates");
});

test("tabTitle uses navigation labels for plain sections", () => {
  const expected = {
    clients: "Clients",
    templates: "Templates",
    "check-ins": "Check-ins",
    messages: "Messages",
    notes: "Notes & to-dos",
  };
  for (const [section, title] of Object.entries(expected))
    assert.equal(tabTitle({ section }, state), title);
});

test("tabIcon follows the sidebar navigation icons", () => {
  const expected = {
    clients: "Users",
    templates: "Layers3",
    "check-ins": "CalendarDays",
    messages: "MessageCircle",
    notes: "NotebookPen",
  };
  for (const [section, icon] of Object.entries(expected))
    assert.equal(tabIcon({ section }), icon);
});

test("layout operations never mutate their input", () => {
  const before = deepFreeze(
    layout(
      [
        pane("left", [
          ["a", clientsPage],
          ["b", amara],
        ], 1),
        pane("right", [["c", messagesPage]]),
      ],
      "left",
      0.6,
    ),
  );
  const snapshot = structuredClone(before);
  openInPlace(before, "left", amaraMessages);
  openNewTab(before, "left", amaraMessages);
  openBeside(before, templatesPage);
  activateTab(before, "right", "c");
  focusPane(before, "right");
  closeTab(before, "left", "b");
  moveTab(before, "a", "right", 0);
  setSplit(before, 0.9);
  splitWithTab(before, "a");
  splitTwoTabs(before);
  mergePanes(before);
  assert.deepEqual(before, snapshot);
});
