# Competition planning: product plan and developer handoff

Prepared 2026-11-13, updated 2026-11-16 with the owner's answers and her Google Sheet, for the `/coach` workspace in the `ui sys` prototype. Nothing in the app was changed while writing this. It builds on the notes and tasks handoff and the settings handoff, and refers to both.

## 1. The idea: four zoom levels

Competition planning gets easy when each question has its own zoom level, and the coach drills in from the show:

| Zoom level | Time scale | The coach's question | Where it lives |
| --- | --- | --- | --- |
| Season | Months | Which shows are coming, who competes where, am I going? | New sidebar section **Competitions** |
| Prep | Weeks | How many weeks out is each athlete, and is the prep on track? | Athlete profile header, overview, Timeline and roster |
| Peak | Days | What is prescribed for each day, what did the athlete track, and what changes tomorrow? | **Peak view** of the athlete's Tracker tab, over a custom date range |
| Show day | Hours | What happens when, from tanning to stage? | **Show day** schedule on the athlete's competition entry, plus a merged run of show for the coach |

Two objects carry everything:

- An **entry**: one athlete in one competition ("Amara Lewis, Bikini Open 163 cm, PCA German Championships"). Weeks out and the show-day schedule belong to the entry. An athlete doing two shows has two entries.
- A **peak block**: a custom date range on the athlete's tracker (for example 3 weeks before the first show through the reverse after the second). It holds the day-by-day prescription and the day types. It can cover one show or several.

Peak is not a phase in the phase plan. The demo data already merged the old "Peak week" phase back into prep, and that stays.

### Owner decisions, 16 Nov 2026

These are settled and override anything else in this document:

- **Peak and show day are equally important.** They serve different purposes. The build order in section 12 only reflects dependencies, not priority.
- **Athletes see whether their coach will be at the show.** Travel details stay private.
- **Only the coach changes the stage time.** The athlete app shows it read-only and marks updates.
- **Divisions are a fixed list:** Fit Model, Bikini, Wellness, Figure, Women's Physique, Women's Bodybuilding, Men's Physique, Classic Physique, Men's Bodybuilding. Federations come from the research in section 3, with free text for anything else.
- **The peak tracker is a different view of the normal tracker.** It shows what the athlete tracked and what is prescribed for each day, side by side. It is not a separate log.
- **Peak length is custom.** A peak block starts and ends on any dates the coach chooses, earlier or later than 7 days out. There is no fixed timeframe.
- **Athletes see all upcoming days of their block,** not only today.
- **Keep the app's style and UI.** The sheet is a reference for structure and content, not for its look. Day types use the app's existing chips, not colored cells.
- **The sheet's columns, clarified:** the checkbox after the notes marks the days the athlete has to **check in**. "ANDR." stands for androgens, an oral pre-workout dose in mg, prescribed per day. "Peeling" (not feeling) marks the days the athlete exfoliates to prepare for tanning, next to Shaving.
- **Check-ins inside a peak block are minimal:** mostly photos or videos and a quick note. Everything else is documented in the tracker.

## 2. Product context the developer must respect

- The product is a premium tool for bodybuilding coaches preparing athletes for competition. This feature is the core of that promise. The owner runs it in a Google Sheet today (section 4); the app has to be at least as fast as that sheet, and better wherever an app can be.
- Speed for the coach matters more than configuration. Every screen works with almost nothing filled in.
- Browser-only prototype with local storage. Coaches enter competitions themselves; there is no federation database or import. The demo seeds a few fictional shows.
- The app records what the coach prescribes. It never suggests water, sodium or carbohydrate amounts, and templates ship without numbers. Water and sodium changes carry real health risks, and the coach is the qualified person. Anything else the coach prescribes per day, such as a compound and its dose, goes into coach-defined prescription columns (a label and a unit, section 8) or free-text notes. The app ships no substance list, no default doses and no suggestions.
- Reuse what exists: phases (`plans/phase-planning.ts`), timeline events (`athlete/timeline.ts`), temporary nutrition plans (`TemporaryNutrition` in `plans/types.ts`), training plans and sessions, activity targets, the tracker (`client.tracking`, `PARAMETERS`, custom parameters, the Tracker tab), check-in photo upload (`media.tsx`), Messages and the athlete app.
- Preserve the VARI8 visual language and shared controls. Verify both modes, Platinum (the default brand color) and a dark brand color, open popups, keyboard use and phone layouts.
- The owner reviews one feature at a time.
- Keep the local preview stopped unless the owner asks for it.

## 3. Research summary

### Coaching tools

| Product | What it does | Take | Skip |
| --- | --- | --- | --- |
| Kahunas Roadmaps | A Season track per client showing 6 months, 12 months or every phase, with today marked and gaps called out in weeks. | A season track with today marked; "what's next" at the top of the profile | Auto-assigning programs per phase |
| Colossus Stage Mode | A macrocycle anchored to a stage date; phase boundaries compute backwards. A daily peak card the athlete ticks off on mobile. | Plan backwards from the show date; a daily card in the athlete app | Lagging-parts radar, symmetry tracking |
| Zenith Peak Week Wizard | One grid for every date leading into the show (day type, macros, salt, water, workout, cardio, steps, supplements, check-in). A date-specific assignment overrides the normal weekly pattern for that day only, picked from existing plan options and workout days. Client-visible notes per date. A timestamped show-day runsheet. | Day types, per-date overrides that fall back to the normal plan, notes per day, the runsheet | PED fields |
| CoachPilot peak week tracker | One row per day: morning weight, carbs planned vs eaten, protein, fat, water, sodium, training, cardio, posing, sleep, a 1 to 10 look score, client and coach notes. "Log what you prescribed and what happened, so every peak week teaches you something about that client." | Planned vs actual side by side, a look score, coach notes for tomorrow, keeping past blocks as learning | Nothing |
| StagePrep | Anchors macros, daily logs, weekly check-ins and reminders to one fixed competition date. | The show date as the anchor for countdowns | Automatic macro suggestions |

### Peak and show day practice

Coaches track photos daily and often twice a day, morning weight, carbs, water and sodium, digestion, sleep, and warning signs such as dizziness, cramping or confusion. The look is described from flat to full to "spilled". Check-ins move from weekly to daily.

Show day has no universal schedule. Coaches build it backwards from the expected stage time around fixed event times (registration, weigh-in, athlete meeting, prejudging, finals): tan base coat, top coat and touch-ups, hair and makeup, meals at set times, pump-up shortly before stage, glaze, stage. Stage times shift during the day, so times relative to stage are more useful than fixed clock times. Packing lists are part of every guide.

### Federations

Suggestions for the federation field, grouped as they appear to coaches. Free text stays available, and national affiliates are entered with their name (for example "IFBB Austria (ÖABFV)").

| Group | Federations |
| --- | --- |
| IFBB amateur and its national affiliates | IFBB (for example IFBB Austria ÖABFV, DBFV Germany) |
| IFBB Pro League and its amateur route | IFBB Pro League, NPC, NPC Worldwide (national branches such as NPC Worldwide Germany) |
| Other untested federations | PCA (including PCA Germany), NABBA, WABBA, WBFF, WBPF, NAC |
| Drug-tested (natural) federations | WNBF (and affiliates such as WNBF Germany), INBA / PNBA (GNBF in Germany), ICN, OCB |

Each competition can also be marked **Drug-tested**, because natural federations add steps such as polygraph or doping-control registration that the coach has to plan around.

Sources for all three parts are listed at the end.

## 4. What the owner's sheet shows

The owner's current Google Sheet is the best reference for how this should work. What it does, and how the app maps it:

| In the sheet | What it means | In the app |
| --- | --- | --- |
| Season labels down the left side ("Fall season 2024", "Spring season 2025") | Peak blocks grouped by season | Optional named seasons on the Competitions page; peak blocks list under their season |
| One row per day, blocks of a week, many weeks long | The range is custom, often 2 to 4 weeks, sometimes spanning two shows | Peak blocks with any start and end; rows are days, grouped by week |
| "Setup" column with colored labels: Diet baseline, Linear load, Load / taper / hold, Refeed, Reverse, and the show itself in red | Each day has a day type | Day types: a short label on the app's standard chip, picked per day; show days are set automatically from entries and use the accent chip |
| Future blocks with only day types and dates filled in | The coach sketches the structure first and adds numbers later | Creating a block fills dates and the normal plan; day types can be set for a whole range in one go |
| Notes column ("Clen auf 60mcg", "check", "Ab hier wieder ins normale Sheet wechseln") | Free notes per day, and the point where the coach switches back to the normal sheet | Coach note per day. No switching: outside the block the Tracker shows its normal view. |
| Checkbox after the notes | The athlete checks in that day | A **Check-in** column: ticking a day schedules a check-in for the athlete on that date, using the existing check-in dates, and the cell then shows its status (due, submitted, feedback sent) |
| Bodyweight AM and PM | Two weigh-ins a day | Morning and evening bodyweight in the normal tracker (a new evening bodyweight parameter) |
| Nutrition C, P, F with cells tinted by day type | Prescribed macros per day | Per-day nutrition, as macros (IIFYM) or as a meal plan option, with tracked intake beside it |
| Electrolytes: salt (g), water (L or ml) | Prescribed per day | Salt and water per day, with tracked salt and water beside them |
| Training: session, "ANDR.", intensity ("normal", "intro", "full", "2-3 RIR") | Session per day, the oral pre-workout androgen dose in mg, and how hard | Session from the training plan (or rest or a custom session) and intensity per day, with done status from the training log. The dose is a coach-defined prescription column ("Andr.", mg) placed in the Training group. |
| Expenditure: cardio (min), steps | Prescribed per day | Cardio and steps per day, with tracked steps and cardio beside them |
| Additional info: peeling, shaving, travel ("Zugfahrt VIE-FFM (9:30-17:30)", "Fahrt nach Koblenz") | Tanning preparation and logistics per day | Peeling day and shaving day (planned by the coach, ticked off by the athlete) and travel per day; travel also appears in the show-day schedule |
| Show-day sheet: date, estimated stage time, tanning company and time, fluid guidance, then a 30-minute grid with time, "hours out" and instructions (meals with amounts, base coat, top coat, registration highlighted, make-up, "send form check to Chris", 90 and 60 minutes pre-stage blocks) | The show-day schedule, built backwards from the estimated stage time | The show-day schedule in section 8, with the same header, the hours-out column, highlights, a 30-minute grid option, and form-check requests sent to the coach in the app |

What the app adds that the sheet cannot do: the prescription reaches the athlete's app the same minute, the athlete logs into the same view instead of messaging numbers, planned and tracked values sit in one cell with deviations marked, changing the stage time moves every relative item, form checks arrive in the coach's Messages, one change to a competition updates every athlete at that show, and past blocks are kept and copied.

## 5. What exists in the app today

| Piece | Where | State |
| --- | --- | --- |
| Phases (name, start, duration in weeks, back to back) | `plans/phase-planning.ts`, edited on the Timeline tab | Works |
| Timeline events: deload, intro week, diet break, refeed | `athlete/timeline.ts` | Works |
| Temporary nutrition plans by date range (refeed, diet break, custom) | `TemporaryNutrition`, `nutritionForDate` | Works; the athlete app shows them with a banner |
| Training deload and intro adjustments | `TrainingAdjustment` (Mon to Sun weeks) | Works; no single-day session override |
| Activity targets (steps, cardio) with dated changes | `targets/` | Works; weekly, not per day |
| `contestDate` on the athlete and a `weeksOut()` helper | `model.ts`, `athlete/timeline.ts` | Saved and seeded, never shown. The owner earlier called the contest date "a later add-on"; this is that add-on. |
| Tracker | `client.tracking` (one entry per date with values by parameter id), a large parameter catalog (bodyweight, weigh-in time, carbs, protein, fat, water, salt, sodium, steps, cardio, sleep, digestion and more), custom parameters, Tracker tab | One bodyweight per day, no photos, no prescription shown |
| Check-in photos | Submissions with pose photos | Works; reuse the upload path |
| Competitions, entries, peak blocks, show day | | Do not exist |

## 6. Season: the Competitions section

### Navigation

New sidebar item **Competitions** (icon: lucide `Trophy`), between Check-ins and Messages. Route `section=competitions` with `tab=season` (default) or `tab=list`, and `competition=<id>` for one show.

### Season view

```
Competitions                     [ Season | List ]  Season: [Fall 2026 ▾]  [+ Add competition]

2026      Aug        Sep        Oct          Nov         Dec
           |          |     today|           |           |
Shows                      ◆ PCA German Ch. 3 Oct     ◆ GNBF Int. 28 Nov
                             You: Going · 3 athletes    You: Remote · 1 athlete

Amara Lewis  [====== Prep · 16 wk ======][peak]◆[ Reverse ]
Theo Grant          [==== Prep · 12 wk ====][peak]◆
Lena Brandt                     [========= Prep ========][peak]◆
```

- A month axis with today marked, 6 or 12 months, scrollable.
- **Seasons** are optional named date ranges ("Spring 2027", "Fall 2026") the coach creates once; the selector filters the view and groups the list. Without seasons, the view shows the next 12 months.
- The top row shows competitions with name, date, coach attendance and athlete count.
- One row per athlete with an entry in view: phases as bars (existing phase plan), peak blocks as a band, shows as markers. Athletes without entries are not shown.
- Clicking a show opens the competition panel; clicking an athlete row opens their Timeline; clicking a peak band opens the Peak view.
- Phone: a vertical list of months with shows and athletes under each.

### List view

Upcoming competitions: date, name, federation, drug-tested, location, coach attendance, athletes entered, next deadline ("Registration in 23 days", red under 7 days). Past competitions collapse under "Past", with results.

### Competition panel

Opens as a right-hand panel on wide frames and a full-screen sheet on phones.

```
PCA German Championships                                     [Edit] [...]
PCA · Sat 3 Oct 2026 · Kongresshalle, Vallendar

Registration closes   Sat 26 Sep
Posing music due      Sat 26 Sep
Registration on site  Sat 3 Oct, 10:30
Prejudging            Sat 12:00
Finals                Sat 18:00

You                   [ Going ▾ ]   Arrive Fri 2 Oct · Hotel Koblenz
                                                   [Open run of show]
Athletes (3)
  Amara Lewis   Bikini · Open 163 cm      Registered   3 weeks out   Peak: planned   Show day: draft
  Theo Grant    Men's Physique · Novice   Planned      3 weeks out   Peak: none      Show day: none
  Lena Brandt   Classic Physique · Open   Considering  3 weeks out
                                                   [+ Add athlete]
```

- **Competition fields:** name, federation (suggestions from section 3 plus free text), drug-tested, date (and end date for multi-day events), venue, city, website, registration deadline, other deadlines (a small list: label and date, for example "Posing music"), and event times (registration or check-in, weigh-in, athlete meeting, prejudging, finals). Notes.
- **Coach attendance:** Going / Maybe / Not going / Remote, with private travel fields (arrive, leave, hotel, notes). Athletes see attendance only (decision).
- **Entries:** athlete, divisions (multi-select from the fixed list: Fit Model, Bikini, Wellness, Figure, Women's Physique, Women's Bodybuilding, Men's Physique, Classic Physique, Men's Bodybuilding), class (free text, for example "Open 163 cm", "Masters 40+", "Light heavyweight", because federations differ), status (Considering / Planned / Registered / Competed / Withdrawn).
- After the show date, each entry asks for a result (placing, note) and offers "Write peak debrief" (section 7).

### Tasks and reminders (ties to the notes and tasks handoff)

- Deadlines (registration, posing music and others) on a Planned or Registered entry create automatic "Needs attention" items 14 days before, in Tasks > Today. Registration items disappear once the entry is Registered.
- Coach attendance Going adds the show to the coach's Tasks Upcoming view.
- A coach away at a show is not on vacation. If the coach wants check-ins moved around show weekend, they add a vacation in Settings (settings handoff), which already reschedules check-ins.

## 7. Prep: weeks out on the athlete

- **Profile header subline:** "Prep · Week 13 of 16 · 3 weeks out · PCA German Championships". Two shows: "3 weeks out · PCA German Championships, then GNBF International 8 weeks later". After the last show: "Reverse · 2 weeks since GNBF International".
- **Overview card "Next show"** (new widget, medium, on by default for athletes with an entry): show name and date, weeks and days out in large numbers, entry status, coach attendance, peak block status, show-day schedule status, next deadline.
- **Timeline tab:** show markers, peak block bands, and a "Weeks out" toggle on the week axis that labels weeks "3 wk out" counting down to the next show.
- **Roster:** a sortable "Weeks out" column.
- **Plan back from a show:** in the Timeline phase editor, pick an entry and enter the prep length in weeks (and optionally a reverse phase length). The helper sets the first phase's start so prep ends the day before show day, and appends a reverse phase after it. It only computes existing phase fields, with a preview before applying.

Weeks out uses the existing `weeksOut()` against the next entry that is not Withdrawn. Show "3 weeks out", and "10 days out" in the last 14 days.

**Athlete app:** a countdown card on Home ("PCA German Championships · 3 weeks out"). Tapping it shows the show details, division and class, and "Your coach will be there" / "Your coach will support you remotely".

## 8. Peak: the Peak view of the tracker

### What it is

The athlete's **Tracker** tab gets a view switch: **Daily** (today's view, unchanged) and **Peak**. The Peak view is the same tracker data, laid out like the owner's sheet: one row per day, grouped by week, with column groups. Every metric column shows what is **prescribed** for that day and what the athlete **tracked**, in the same cell.

The Peak view always works for any date range, because prescriptions fall back to the athlete's normal plans (meal plan option or macros for that weekday, scheduled training session, activity targets). A **peak block** saves a range, its columns, its day types and the day-by-day changes the coach makes. Outside a block, the Tracker opens in its Daily view; inside a block it opens in Peak.

### Creating a block

"Plan peak" from the competition panel, the Next show card, the Timeline or the Tracker opens a small dialog:

- **Start and end:** any dates. Defaults: 14 days before the first show in view through 2 days after the last show the coach picks. Nothing is fixed (decision).
- **Shows in this block:** every entry whose show day falls inside the range is listed and ticked; their days become show days automatically.
- **Start from:** Normal plan (default) / Copy a past block from this athlete (shifts it so the show days line up) / A saved block template (structure and day types only, no numbers).
- **Season:** optional.

The block can be extended or shortened later by dragging its first or last week, or with the dates in its header. Shifting a show date offers to shift the whole block.

### The grid

```
Amara Lewis · Tracker   [ Daily | Peak ]   Block: Fall 2026 · 14 Sep to 5 Oct   Show: [Both ▾]  [Columns]

                                     BODYWEIGHT  NUTRITION       ELECTROLYTES  TRAINING                   EXPENDITURE    MORE
Day type          Day        Check-in AM    PM   C    P    F     Salt  Water   Session     Andr.  Int.    Cardio Steps   Peel Shave Travel
Diet baseline     Mo 14 Sep  ✓ sent   52.7  53.6 90   144  36    16    6.5     -                          35     15k
Diet baseline     Tu 15 Sep           52.2  53.9 117  146  33    16    6.5     Push A      5      normal  25     15k
Linear load       We 16 Sep  ✓ sent   51.9  53.6 149  143  37    16    6.5     Pull/Quads  5      normal  25     15k
...
Load/taper/hold   Fr 2 Oct   ✓ due    51.7  52.9 339  132  43    14    6.0     Upper pump  5      2-3 RIR -      10k     ✓    ✓     Train to Koblenz 9:30
[Show day]        Sa 3 Oct            51.6       show-day plan                 -                                                    → Show day schedule
Reverse           Su 4 Oct
```
- Sticky left columns: day type chip, day and date, and the check-in tick. The coach note opens from a note icon on the row (and shows as a tooltip and in the row detail), so the grid stays narrow.
- **Show: Both / Plan / Tracked.** In Both, a cell shows the tracked value large and the prescribed value small below it ("420 / 450"); a dot marks a deviation beyond a tolerance (default 10 percent, per column). Columns that only exist on one side (AM weight is tracked only; Session is prescribed, with a tick when the training log has the session done) show one value.
- **Today's row** is highlighted. Past rows lock their prescription (what was prescribed stays as a record); "Edit past day" is explicit.
- **Weeks** are separated like the sheet, with a weekly summary row (average AM weight, change against last week, average carbs). The summary can be collapsed.
- **Phone:** the grid becomes one card per day with the same groups stacked; swiping moves between days.

### Columns

Default column groups follow the sheet. The coach adds or removes columns per block from a "Columns" menu (any tracker parameter, including custom parameters, plus the prescription fields). A column layout can be saved as the coach's default for new blocks.

| Group | Column | Prescribed from | Tracked from |
| --- | --- | --- | --- |
| Bodyweight | AM | | Tracker `weight` (morning) |
| | PM | | New tracker parameter `weight-pm` (evening bodyweight) |
| Nutrition | C, P, F (and kcal, optional) | Day override, else the normal plan for that date (`nutritionForDate`) | Tracker `carbs`, `protein`, `fat`, `calories` |
| Electrolytes | Salt (g) | Day override | Tracker `salt-intake` (or `sodium-intake` in mg, per block setting) |
| | Water (L) | Day override, "To thirst" allowed | Tracker `water` |
| Training | Session | Day override, else the scheduled session | Training log done tick |
| | Coach-defined column, for example "Andr." (mg) | Day override | |
| | Intensity | Day override (free text with suggestions: normal, intro, full, pump, 2-3 RIR) | |
| Expenditure | Cardio (min) | Day override, else activity target | Tracker `cardio-duration` |
| | Steps | Day override, else activity target | Tracker `steps` |
| Check-in | Check-in | Ticked by the coach: schedules a check-in on that date | Check-in status (due, submitted, awaiting feedback, feedback sent) |
| More | Peel | Day override (planned peeling day for tanning prep) | Ticked by the athlete |
| | Shave | Day override (planned shaving day) | Ticked by the athlete |
| | Travel | Day override (text) | |
| | Look (optional, off by default) | | New tracker parameter `look` (Flat / Full / Spilled plus 1 to 10) |
| | Posing (min) | Day override | New tracker parameter `posing-minutes` |
| | Photos | | AM and PM photos (front, side, back) |
| | Symptoms | | New tracker parameter `peak-symptoms` (Dizziness, Cramps, Headache, Nausea, Confusion, Other) |

The new parameters (`weight-pm`, `look`, `posing-minutes`, `peak-symptoms`) join the normal catalog, so coaches can also use them outside peak blocks.

**Coach-defined prescription columns.** In the Columns menu, "Add prescription column" asks for a label, a unit (optional), a type (number, text or tick) and the group it sits in. The column is saved to the coach's workspace list, so it can be reused in every block, and it is prescribed per day like the built-in columns. Examples: "Andr." in mg in the Training group, as in the owner's sheet; a supplement timing; a second cardio slot. These columns show in the coach's Peak view and in the athlete's own app only. They never appear in the season view, the roster, the run of show or any other athlete's screens, and templates never carry their values.

**Check-in days.** Ticking the Check-in cell for a day schedules a check-in for that athlete on that date through the existing additional check-in dates (`state.extras`); unticking removes it.

**Peak check-in form (owner decision).** Check-ins on block days are minimal, because the tracker already holds the numbers. They use the existing "Custom update" check-in type (`Extra.type: "Custom"`), set up as a peak check-in with only:

- **Photos**, with the poses the coach picks for the block (for example front relaxed, front double biceps, back, side), taken in the app the same way as check-in photos today.
- **Video** (optional per block), for example a posing round or a quarter-turn sequence. Reuse the attachment handling Messages already has.
- **A quick note** from the athlete, one text field.

No questionnaire, no metrics: weight, intake and the rest come from the tracker for that day and are shown next to the check-in in the coach's review, so the coach sees photos and that day's tracker row together. The coach sets the poses and the video option once per block (in the block's settings, with "Save as my default"). The coach's reply works like any check-in response, and a short reply ("Looks good, hold the plan") is the common case, so the review opens with the reply field focused. Recurring weekly check-ins that the coach keeps inside a block also switch to the peak form for those days, unless the coach turns that off for the block.

The rest of the check-in-day behaviour:

- Days that already have a recurring check-in show ticked; unticking one of those skips that occurrence, using the check-in moves from the settings handoff (`to: null`).
- The cell shows the check-in's status from `eventsBetween`, and clicking it opens the submission or review.
- The athlete sees check-in days in their upcoming days.

### Customizing the Peak view

The Peak view is customized the same way as the normal tracker, with the same building blocks. Nothing here is a second, separate system.

- **Same parameters.** Columns come from the tracker's parameter catalog (`PARAMETERS`) and the workspace's custom parameters, exactly the list the template Tracker setup offers. "Create parameter" in the Columns menu opens the existing custom parameter dialog (`custom-parameter-dialog.tsx`: name, type, unit, decimals, weekly summary, scale, options). A parameter created there is added to the workspace catalog and can be used in the normal tracker too.
- **Same field settings.** Each column carries the same settings as a tracker field (`FieldConfig`): unit, decimals and weekly summary (average, sum, count or none), used for the week summary rows.
- **Same grouping.** Column groups work like the tracker layout groups (`TrackerLayout`): rename a group, reorder groups and columns by dragging or with move buttons, collapse a group, add a new group. The sheet's groups (Bodyweight, Nutrition, Electrolytes, Training, Expenditure, More) are only the starting layout.
- **When the athlete is asked.** Every tracked column has a log setting: Morning, Evening, Both (two readings that day, shown as two sub-columns like AM and PM bodyweight) or Not asked (coach view only, for example a value the coach reads from photos). This decides what appears in the athlete's Morning and Evening logs.
- **Prescribed, tracked or both.** Every column is prescribed only (session, intensity, travel), tracked only (AM weight, photos) or both (carbs, water, steps), and the cell display follows from that.
- **Optional like the normal tracker.** The normal tracker has no required fields, so the Peak view does not add any. Missing entries show as empty cells, and a day with nothing logged by the evening creates a "Log missing" item for the coach.
- **Where a layout comes from.** A new block starts from, in order: the layout of the block it was copied from, the Peak layout saved on the athlete's template variant (a new "Peak view" part of the template Tracker setup, next to the normal tracker fields), the coach's saved default, then the sheet's default layout. Changing a block's layout only changes that block, with "Save as my default" and "Save to template" as explicit actions.
- **Per athlete.** As with the client setup for the normal tracker, a block's layout can differ per athlete without touching the template.

### Day types

- A day type is a short label: **Diet baseline, Linear load, Load / taper / hold, Refeed, Reverse, Diet break** to start, editable and extendable by the coach as a workspace list. **Show day** is automatic for entry dates and cannot be removed from those days.
- Set per day from the chip, or for a range: select several rows and choose a day type.
- Day types use the app's existing chip style (decision: keep the app's style and UI). Show days use the accent chip, like other selected or important states. No colored cells or new color sets, so the VARI8 rule that surfaces stay achromatic holds. Consecutive days of the same type can be read from the chips alone, and the week separators keep the grid scannable.
- Day types are labels, not protocols. Choosing one does not change any numbers. "Fill from the previous day of this type" copies that day's prescription if the coach wants it.

### Fast daily changes

This is the part that has to beat the sheet:

- Click a prescribed cell to edit in place. Enter moves down to the next day, Tab moves right, Escape cancels. Changes save immediately with Undo in a toast.
- Select cells down a column and **Fill down**, or type one value into a multi-day selection.
- Row menu: Copy day, Paste day, Reset to normal plan, Set day type, Add note.
- Week menu: Copy week to another week, Shift block.
- Nutrition cell: for IIFYM athletes the C, P and F cells are typed directly; for meal plan athletes the cell is a `Select` of the plan's options (Training day, Rest day, Refeed day, Custom for this day), with macros shown read-only. Both write a one-day `TemporaryNutrition` (kind `custom`, label "Peak · Linear load") only when the day differs from the normal plan, so the athlete app keeps working through `nutritionForDate`.
- Training cell: `Select` of the plan's sessions plus Rest and Custom.
- Every change to today or a future day updates the athlete app at once and marks the day "Updated 14:20 by your coach".

### The athlete's side

- During a block, the athlete app Home shows a **Today** card for the block: day type, days out, today's prescription (nutrition with a tap through to meals or macros, salt, water, session and intensity, any coach-defined columns such as the pre-workout dose, cardio, steps, posing, check-in, peeling and shaving days, travel) and the coach's athlete note.
- Below it, **Coming up** lists every remaining day of the block with its full prescription (decision: athletes see all upcoming days). Each day is a compact row that expands; days the coach changed show "Updated by your coach". Past days of the block collapse under "Earlier".
- Two log buttons, **Morning** and **Evening**. Their fields come from the block's columns and each column's log setting (see "Customizing the Peak view"). The default layout asks in the morning for bodyweight, photos, sleep and digestion, and in the evening for bodyweight, photos, intake (carbs, protein, fat, or "followed the plan" for meal plan athletes), water, salt if prescribed, cardio, steps, posing, symptoms and a note. Symptoms are always in the evening log, whatever the layout, because they drive the safety alert. Both logs write to the normal tracker for that date, which is why the coach's Peak view fills in.
- Any symptom creates an urgent "Needs attention" item for the coach and a red marker on that row, and shows the athlete: "Your coach has been notified. If you feel unwell, stop and seek medical help." The app does not interpret symptoms beyond that.
- Check-in days come from the block's Check-in column, so the coach decides which days inside the block need a check-in. On those days the Today card shows **Check in**, which opens the peak check-in: photos in the poses the coach chose, a video if the block asks for one, and a quick note. Peeling and shaving days have a tick in the Today card.

### After the show: debrief

After the last show in a block, the block asks for a debrief: what worked, what to change, the look on stage, placings (from the entries). Next time the coach plans a block for this athlete, the last block and its debrief open beside the new one, and "Copy a past block" brings its structure and numbers over.

## 9. Show day: the schedule

### Header

Matches the owner's show-day sheet, with the coach's logo from Branding at the top:

| Field | Example | Who edits |
| --- | --- | --- |
| Date | Sat 3 Oct | From the competition |
| Estimated stage time | 16:00 | Coach only (decision) |
| Tanning | Pro Tan, 07:30 | Coach; company from a free-text field with suggestions from past entries |
| Fluid guidance | "Sip to thirst. Until stage time about 1500 to 2000 ml, Powerade on top." | Coach; free text |

### Schedule

```
PRGRSS. (coach logo)
Amara Lewis · PCA German Championships · Sat 3 Oct           Stage ≈ 16:00  (updated 12:40)
Tanning: Pro Tan 07:30        Fluid: sip to thirst, about 1500 to 2000 ml until stage

TIME   HRS OUT   INSTRUCTIONS
05:30  10:30     Wake up, some fluid, morning routine. 2 rounds of posing.
                 Live form check with Chris                         [Send form check]
07:00  09:00     Meal 1
                 20 g oats, 40 g Himmeltau, 10 g nut butter, 75 g chicken, 2 g salt
07:30  08:30     Tanning · Base coat
09:00  07:00     Form check to Chris                                [Send form check]
10:00  06:00     Tanning · Top coat
10:30  05:30     Registration                                        (highlighted)
11:00  05:00     Meal 2
                 60 g Himmeltau / rice pudding, 20 g dark chocolate, 75 g chicken, 2 g salt
11:30  04:30     Make-up
13:00  03:00     Form check to Chris                                [Send form check]
14:30  01:30     About 90 min pre-stage
                 4 corn cakes, 20 g rice syrup or honey, 2 dates, 1 g salt
15:00  01:00     About 60 min pre-stage
                 Pump booster, sip slowly, 1 g extra salt. Sip Powerade while pumping.
15:40  00:20     Pump-up · Glaze
16:00  00:00     Stage
```

- **Two time columns, like the sheet:** clock time and hours out. Every item is either fixed to a clock time (registration at 10:30) or relative to the stage time (90 minutes before stage). Both columns show for every item.
- **Changing the estimated stage time** (coach only) moves every relative item and leaves fixed items where they are. The athlete app updates and shows "Stage time changed to 16:40 by your coach". Fixed items that now clash with a moved item are marked for the coach.
- **Items** have a time, a category, a title, a body and options. Categories: Travel, Registration and check-in, Weigh-in, Athlete meeting, Tanning, Hair and make-up, Meal, Fluid, Pump-up, Glaze and oil, Posing, Form check, Stage, Rest, Other. The body is multi-line text with simple formatting (bold title line, line breaks), because meal items list exact amounts as in the sheet.
- **Highlight** marks an item that must not be missed (registration in the sheet).
- **Form check** items show a **Send form check** button in the athlete app: the athlete takes a photo or short video, and it arrives in the coach's Messages labelled with the item ("Form check 09:00 · Show day"). This replaces "send it to Chris" over WhatsApp.
- **Event times** from the competition (registration, weigh-in, prejudging, finals) can be inserted in one tap and stay linked: editing the competition updates the item for every athlete at that show.
- **Meals** can link to a nutrition option from the peak block's show day, or be typed directly.
- **Grid option:** "Show every 30 minutes" displays empty half-hour rows like the sheet, so the coach sees gaps in the day. Off by default in the athlete app.
- **Other days:** add the day before (travel from the peak block's Travel column is pulled in, tan base coat if done the evening before, check-in) and the day after if needed.
- **Packing list** with checkboxes.
- **Done ticks:** the athlete ticks items off; the coach sees them.
- **Templates:** save and start from templates ("Bikini, evening stage"). Templates keep relative times and categories, without amounts.
- **Print and PDF:** a print layout matching the sheet (logo, header cards, time, hours out, instructions) for coaches who want a paper copy backstage.

### The coach's run of show

From the competition panel, **Run of show** merges every athlete's schedule at that show into one timeline for the coach, sorted by time and marked by athlete initials: two pump-ups at 15:40, Amara on stage at 16:00, Theo at 16:45. Each line links to the athlete's schedule. Changing one athlete's stage time from here is the fastest way to react when the show runs late.

### The athlete's view on show day

On show day and the day before, the athlete app Home shows the schedule as the main card: "Next up" with a countdown ("Pump-up in 25 min"), then the rest of the day, in large high-contrast text in both modes, with done ticks and the Send form check buttons. The stage time is read-only.

## 10. Data model

All new data is optional, so existing saved workspaces keep loading. Competitions, entries and schedules are top level because competitions are shared across athletes; peak blocks are top level too, keyed by athlete.

```ts
type Season = { id: string; name: string; startDate: string; endDate: string };

type Competition = {
  id: string;
  name: string;
  federation?: string;
  drugTested?: boolean;
  date: string; // show day, YYYY-MM-DD
  endDate?: string;
  venue?: string;
  city?: string;
  website?: string;
  registrationDeadline?: string;
  deadlines?: { id: string; label: string; date: string }[]; // "Posing music"
  times?: {
    registration?: string; // local date-time, "2026-10-03T10:30"
    weighIn?: string;
    athleteMeeting?: string;
    prejudging?: string;
    finals?: string;
  };
  notes?: string;
  attendance?: "going" | "maybe" | "not-going" | "remote"; // visible to athletes
  travel?: { arrive?: string; leave?: string; hotel?: string; notes?: string }; // private
};

type Division =
  | "fit-model" | "bikini" | "wellness" | "figure" | "womens-physique"
  | "womens-bodybuilding" | "mens-physique" | "classic-physique" | "mens-bodybuilding";

type CompetitionEntry = {
  id: string;
  competitionId: string;
  clientId: string;
  divisions: Division[];
  classLabel?: string; // "Open 163 cm", "Masters 40+"
  status: "considering" | "planned" | "registered" | "competed" | "withdrawn";
  result?: { placing?: string; note?: string };
};

type DayType = { id: string; label: string }; // workspace list, standard chip style

type PrescriptionColumn = { // workspace list of coach-defined columns
  id: string;
  label: string; // "Andr."
  unit?: string; // "mg"
  kind: "number" | "text" | "tick";
  group: "nutrition" | "electrolytes" | "training" | "expenditure" | "more";
};

type PeakBlock = {
  id: string;
  clientId: string;
  seasonId?: string;
  startDate: string; // any date
  endDate: string; // any date, >= startDate
  entryIds: string[]; // shows inside the range
  layout: {
    groups: { id: string; label: string; columnIds: string[]; collapsed?: boolean }[];
  };
  columns: Record<string, PeakColumn>; // column id -> settings
  saltUnit?: "g-salt" | "mg-sodium";
  days: Record<string, PeakDay>; // YYYY-MM-DD -> overrides only
  debrief?: { worked?: string; change?: string; stageLook?: string; writtenAt: string };
};

type PeakColumn = {
  source: { parameterId: string } | { prescriptionColumnId: string } | { builtIn: "nutrition" | "salt" | "water" | "session" | "intensity" | "cardio" | "steps" | "posing" | "peel" | "shave" | "travel" | "check-in" | "photos" };
  side: "prescribed" | "tracked" | "both";
  log?: "morning" | "evening" | "both" | "not-asked"; // tracked columns only
  unit?: string; // same meaning as FieldConfig
  decimals?: 0 | 1 | 2;
  summary?: "avg" | "sum" | "count" | "none";
  tolerancePercent?: number;
};

type PeakDay = {
  dayTypeId?: string;
  temporaryNutritionId?: string; // one-day TemporaryNutrition when nutrition differs
  salt?: number;
  water?: { liters?: number; toThirst?: boolean };
  training?: { sessionId?: string; rest?: boolean; label?: string; intensity?: string };
  custom?: Record<string, number | string | boolean>; // PrescriptionColumn id -> value
  cardioMinutes?: number;
  steps?: number;
  posingMinutes?: number;
  peel?: boolean;
  shave?: boolean;
  travel?: string;
  athleteNote?: string;
  coachNote?: string;
  peelDone?: boolean; // ticked by the athlete
  shaveDone?: boolean; // ticked by the athlete
  updatedAt?: string; // drives "Updated by your coach"
};

type ShowDayPlan = {
  id: string;
  entryId: string;
  stageTime?: string; // "HH:mm", coach only
  stageTimeUpdatedAt?: string;
  tanning?: { company?: string; time?: string };
  fluidGuidance?: string;
  days: { id: string; label: string; date: string }[];
  items: {
    id: string;
    dayId: string;
    time?: string; // fixed "HH:mm"
    offsetMinutes?: number; // relative to stageTime, negative = before
    linkedEventTime?: keyof NonNullable<Competition["times"]>;
    category: string;
    title: string;
    body?: string;
    highlight?: boolean;
    formCheck?: boolean;
    mealOptionId?: string;
    done?: boolean;
  }[];
  packing: { id: string; text: string; done: boolean }[];
};

// CoachState additions:
// seasons?, competitions?, competitionEntries?, dayTypes?, prescriptionColumns?, peakBlocks?, showDayPlans?
// Check-in days use the existing state.extras and the settings handoff's checkInMoves; PeakDay stores no check-in flag.
// PeakBlock.checkIn?: { poses: string[]; video: boolean; recurringUsePeakForm?: boolean }   (default true)
// Extra gains form?: "peak" so the Custom update renders the peak form (photos, optional video, note)
// Submission photos keep the existing { pose, src } shape; a video is stored like a Messages attachment
// library.peakBlockTemplates?, library.showDayTemplates?   (structure only, no numbers)
// preferences.peakLayout?   (the coach's saved default layout)
// Variant.peakLayout?       (the template's Peak view layout, edited in the template Tracker setup)
// Parameters with log "both" store the evening reading under a paired id (weight -> weight-pm);
// other parameters asked twice add "<id>-pm" readings in client.tracking the same way.
// CoachClient.tracking gains photos?: Record<string, { slot: "am" | "pm"; pose: string; mediaId: string }[]>
// PARAMETERS gains weight-pm, look, posing-minutes, peak-symptoms
```

Rules:

- Every new key uses `opt(...)` in `isCoachState`, `clientGuard` and the tracking guard. Test loading a saved workspace that has none of them.
- Tracked values never live in the peak block. They stay in `client.tracking`, written by the athlete's normal tracker and by the morning and evening logs. The block holds prescriptions and structure only. This is what makes the Peak view "a different view of the normal tracker".
- One helper resolves a day's prescription (for example `prescriptionFor(state, clientId, date)`): block override first, then the normal plan, activity targets and training schedule. The Peak grid, the athlete Today card and the show-day meal links all use it. Training day overrides are new, so the athlete app's session resolution (`scheduledSessions` and its callers) must check it too.
- Deleting a block deletes only the temporary nutrition plans it created (by id).
- `contestDate`: on load, if an athlete has a `contestDate` and no entries, create a competition named "Show on 3 Oct" and a Planned entry, then stop reading `contestDate`. Keep the field in the guard.
- Times are local times in the coach's time zone (settings handoff). Show-day times are venue wall-clock times.
- Photos use the existing media path from check-ins.
- Deleting a competition asks what to do with entries; deleting an entry asks before deleting its schedule and removing it from blocks.

## 11. Files the developer will touch

| File | Change |
| --- | --- |
| `src/components/coach/model.ts` | New types and guards; `Section` adds `"competitions"`; new parameters; `contestDate` migration |
| `src/components/coach/store.tsx`, `coach-app.tsx` | Route and sidebar item |
| `src/components/coach/competitions/` (new) | Season view, list, competition panel, run of show; pure helpers with tests |
| `src/components/coach/athlete/tracker-tab.tsx` and a new `peak-view/` | Daily / Peak switch, the grid, columns menu, layout editing, day types, fill and copy, block dialog; pure helpers (`prescriptionFor`, layout resolution, log fields per slot, deviations, fill, shift, copy block) with tests |
| `src/components/coach/setup-editor.tsx`, `tracker-setup.ts`, `custom-parameter-dialog.tsx` | A "Peak view" part in the template Tracker setup; the parameter dialog opened from the Peak view's Columns menu |
| `src/components/coach/show-day/` (new) | Schedule editor, header, grid option, templates, print layout; pure helper for relative times |
| `src/components/coach/athlete/overview.tsx` | Next show widget, header subline |
| `src/components/coach/athlete/timeline-tab.tsx`, `timeline.ts` | Show markers, peak bands, weeks-out axis, "Plan back from a show" |
| `src/components/coach/clients.tsx` | Weeks out column |
| `src/components/coach/plans/temporary-nutrition.ts` | Create and delete one-day plans for block days |
| `src/components/client-app/training-log/model.ts` and callers | Respect training day overrides |
| `src/components/coach/messages.tsx`, `client-app/mobile/messages.tsx` | Form check messages with their item label |
| `src/components/client-app/mobile/` | Countdown card, block Today card with morning and evening logs, show-day schedule with form check |
| `src/components/coach/athlete-data-demo.ts` | Demo: a season, two fictional shows, Amara in both, a peak block, a show-day schedule |

## 12. Build order and acceptance criteria

Peak and show day are equally important (decision). The order below only follows dependencies: slice 1 creates the competitions and entries that slices 2 and 3 attach to. Slices 2 and 3 do not depend on each other and can be built in parallel or in either order.

**Slice 1: Season and weeks out**

- The coach can add, edit and delete competitions (with federation suggestions, drug-tested, deadlines and event times), seasons, attendance and private travel, and enter athletes with divisions from the fixed list, class and status.
- Season view (6 or 12 months, today marked, season filter), list view with deadlines, phone layout as a vertical list.
- Header, Next show card, Timeline markers and roster column show weeks out against the next non-withdrawn entry, including two-show seasons.
- "Plan back from a show" sets phases with a preview.
- The athlete app shows the countdown, show details and coach attendance.
- An existing `contestDate` becomes a competition and entry.

**Slice 2: Peak view**

- The Tracker tab has Daily and Peak views. A block can start and end on any dates, includes every show in its range, and starts from the normal plan, a past block or a template.
- The grid shows rows per day grouped by week, the default column groups from the sheet, prescribed and tracked values together with deviation dots, today highlighted, past prescriptions locked, weekly summaries, and a day-card layout on phones.
- The Peak view is customized like the normal tracker: columns from the same parameter catalog and custom parameters, the same create-parameter dialog, the same field settings and groups, a log setting per column (morning, evening, both, not asked) that drives the athlete's logs, and layouts that come from a copied block, the template, the coach's default or the sheet's default.
- Day types can be set per day or for a range, in the app's standard chips; show days are automatic and use the accent chip.
- The Check-in column schedules and skips check-ins on block days and shows their status. Block check-ins use the minimal peak form (the coach's chosen poses, optional video, a quick note), and the coach's review shows that day's tracker row beside the photos; Peel and Shave are planned by the coach and ticked by the athlete; coach-defined prescription columns (such as "Andr.", mg) can be added, reused and stay private to the coach and that athlete.
- In-place editing with keyboard navigation, fill down, copy day and week, shift block and undo. Nutrition edits create one-day temporary plans; training overrides change the athlete's session for that date only.
- The athlete app shows the block's Today card and every upcoming day of the block with "Updated by your coach", and the morning and evening logs write to the normal tracker so the grid fills in.
- Symptoms create an urgent alert.
- The debrief is saved and shown when planning the next block.

**Slice 3: Show day**

- Each entry has a schedule with the sheet's header (date, estimated stage time, tanning, fluid guidance), clock time and hours-out columns, fixed and stage-relative items, categories, formatted bodies, highlights, linked event times, extra days, packing list and done ticks.
- Only the coach changes the stage time; relative items move, fixed items stay, clashes are marked, and the athlete app shows the change.
- Form check items let the athlete send a photo or video that arrives in the coach's Messages with the item label.
- 30-minute grid option, templates and a print layout with the coach's logo.
- Run of show merges every athlete at a competition.

## 13. Out of scope

A federation or competition database, online registration, payments, judging scores, live results, push notifications, sharing schedules with tanning teams or make-up artists outside the app, automatic protocol suggestions, recommended water, sodium, carbohydrate or compound values, and any built-in substance list.

## 14. Open questions for the owner

Answered on 16 Nov 2026 (see "Owner decisions" in section 1): both features equally important, athletes see coach attendance, only the coach changes stage time, the fixed division list, the Peak view as a view of the normal tracker, custom block lengths, athletes see all upcoming days, the app's own style for day types, the meaning of the sheet's check-in, "ANDR." and peeling columns, and minimal check-ins (photos or videos and a quick note) inside peak blocks.

No open questions remain.

## 15. Verification expected from the developer

- Unit tests for weeks out with one and two shows and withdrawn entries, plan back from a show, `prescriptionFor` (override, fallback to plan, targets and schedule, coach-defined columns), check-in ticks creating and skipping check-ins, the peak check-in form (poses, optional video, note) for block days and kept recurring check-ins, layout resolution order (copied block, template, coach default, sheet default), log fields per slot including "both" readings, deviation marking, fill down, copy and shift, block range changes, temporary plan creation and cleanup, morning and evening logs writing to tracking, symptom alerts, relative show-day times when the stage time changes, fixed-item clash marking, linked event times, run-of-show merge order, the `contestDate` migration, and loading a saved workspace without any new keys.
- `npm run check` and `npm run ui:check`.
- Browser checks in both modes with Platinum and a dark brand color: the season view at desktop and phone widths, the competition panel, the Peak grid with keyboard editing, fill down and open selects across a 3-week block with two shows, the phone day cards, the athlete Today card with all upcoming days and the logs, the show-day schedule in the athlete app at phone width after a stage time change, a form check arriving in Messages, the print layout, and the run of show with two athletes.
- Start the preview only when the owner asks, and stop it afterwards with `npm run preview:down`.

## Sources

- Owner's Google Sheet: peak tracking blocks and show-day schedule (screenshots, 16 Nov 2026)
- Kahunas Roadmaps (season track): https://kahunas.io/features/roadmaps
- Colossus Stage Mode: https://colossus.fit/features/stage-mode
- Zenith Peak Week Wizard: https://zenithcoach.app/features/peak-week
- CoachPilot peak week tracker template: https://www.coachplt.com/templates/peak-week-tracker
- StagePrep: https://stageprep.app/
- QuickCoach peak week protocol for coaches: https://www.quickcoach.fit/coaching-methods/peak-week-protocol.html
- USA Physique, peak week check-ins: https://www.teamusaphysique.com/post/peak-week/
- Klemczewski, Peaking (presentation): https://revivestronger.com/memberssite/Presentations/Klemczewski%2C%20Joe%20-%20Peaking%20%282020%29.pdf
- Show day schedule (Thefreeway): https://www.the-freeway.com/blogs/news/bodybuilding-competition-day-schedule
- Men's physique show day timeline (Alite Wear): https://www.alitewear.com/blogs/learn/mens-physique-competition-day-timeline
- NPC show day guide (Jacked Alien): https://jackedalien.com/blogs/news/npc-show-day-guide-what-to-expect-when-competing-in-your-first-npc-contest
- Coach competition calendar example (Team Biff): https://teambiffcoaching.com/pages/bodybuilding-competitions
- Federations by contests on record: https://bodybuildingdata.com/federations/
- IFBB member federations: https://en.wikipedia.org/wiki/List_of_IFBB_member_federations
- Natural federations overview: https://naturalbodybuildingresources.com/natural-bodybuilding-federations/
- Federations compared (tested and untested): https://mycompprep.com/bodybuilding-federations/
- IFBB Austria (ÖABFV): https://ifbbaustria.at/
- DBFV (IFBB Germany): https://www.dbfv.de/
- NPC Worldwide Germany / IFBB Pro League Germany: https://www.ifbbproleaguegermany.de/
- PCA German Championships: https://www.pcaofficial.com/germanchampionships
- GNBF (INBA / PNBA, natural): https://gnbf.net/
- WNBF Germany: https://wnbf-germany.de/en/competitions/international-open-championship
