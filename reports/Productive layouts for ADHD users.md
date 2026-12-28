# Keep the place, quiet the screen

InkMap should open ready to write, return people exactly to where they were, and keep everything unrelated to the current note still and quiet. Tabs should be easy to close because they are easy to get back. Split view should be optional, limited to two panes, and used for two things that belong together. **No study was found that tested tabs, split view or note-app layout in adults with ADHD**, so no layout can be called proven for them. The advice below combines a few laboratory studies of adults with ADHD, experiments on the general population, and what ADHD users say about their tools. Reported needs also conflict: some people must see everything, while others need almost nothing on screen. The best answer is therefore a calm default with a few quick switches, not one "ADHD mode".

## Direct evidence covers attention, not layouts

The three kinds of evidence support different claims. Most medical papers were read only as abstracts, and the searches were targeted rather than systematic, so "not found" does not mean "does not exist".

| Kind | What it shows | What it does not show |
|---|---|---|
| **Measured, adults with ADHD** | In a visual search task, distractors caught the eye about as often as in others, but [held it longer](https://doi.org/10.1080/13506285.2024.2328379) (36 vs 46 people). Another study did find [more distractor interference](https://doi.org/10.1037/neu0000020). Planning a complex set of intentions was [much harder](https://doi.org/10.1371/journal.pone.0058338) (45 vs 45), though a different study found planning [relatively preserved](https://doi.org/10.1177/1362361309103790). | Any effect of tabs, panes, sidebars, badges or animation |
| **Measured, general population** | Leaving part of the task visible cut the time to resume from [2.9 to 2.5 seconds](https://www.interruptions.net/literature/Ratwani-HFES07.pdf). Learning material placed together worked better than separated material ([g = 0.63](https://doi.org/10.1007/s10648-018-9435-9)). | That the effects hold for ADHD or add up over a working day |
| **Self-report, ADHD users** | Setup effort, guilt over missed tasks, and forgetting what is hidden | How common these are, or whether a design fixes them |

One common assumption fails here. In a study of 45 men with ADHD and 42 without, the ADHD group [multitasked as well as the others](https://doi.org/10.1007/s12402-011-0056-0) but reported better mood and motivation when doing one task after another. That supports making single-task work easy. It does not support forbidding a second pane.

## Ten layout choices, ranked by support and value

The ranking and confidence levels are judgements. They weigh the strength of evidence, the likely benefit and the risk of harm. **Every recommendation is an inference for InkMap**, even where the evidence behind it was measured.

| Rank | Recommendation | Main basis | Confidence for ADHD |
|---|---|---|---|
| 1 | **Restore the exact place**: tabs and their order, split ratio, cursor, scroll, canvas pan and zoom | Measured, general | Moderate, indirect |
| 2 | **Nothing moves, flashes or pops up unasked**; controls stay in fixed positions | Measured in ADHD (lab) and general; [W3C guidance](https://www.w3.org/TR/coga-usable/) | Moderate, indirect |
| 3 | **Open on something writable, with no setup** | Self-report: interviews, a survey, many comments | Moderate |
| 4 | **Make closing safe**: undo, reopen, and a visible list of put-away tabs | Measured use in a small general trial; self-report | Low to moderate |
| 5 | **Offer one-action split view, two panes at most**, and an equally quick way back to one | Measured, general; ADHD comments divided | Moderate for related material; unknown in ADHD |
| 6 | **Show one current task and its next step** in a fixed place | Measured planning difficulty; self-report | Low to moderate |
| 7 | **Capture a stray thought with one key**, without choosing where it goes | Self-report | Low to moderate |
| 8 | **Show few actions**; whatever is hidden leaves a label or count in a fixed place | W3C guidance; self-report | Low to moderate |
| 9 | **One focus key** hides the surroundings, then restores the previous layout exactly | Extrapolated from distraction studies | Low |
| 10 | **Optional elapsed time or timer**, silent by default | Timing difficulty; a time-aid trial in [children only](https://doi.org/10.1007/s00787-017-1052-5) | Low |

Restoring the place ranks first because it helps after every interruption and costs the user nothing. In general-population experiments, resuming was [harder when visual cues had changed](https://orca.cardiff.ac.uk/33005/). Restoring a file but not its position throws those cues away. For InkMap this matters most on the canvas, where position carries meaning. Scroll should be anchored to a heading or block, so that it survives edits and resizing.

The no-setup start has the clearest user voice. In interviews with 22 adults with ADHD, one said: ["I sometimes spend more time organizing the to-do app than doing the task."](https://arxiv.org/html/2603.17258v1) In a survey of 69 people, not all of them diagnosed, **38.2% named setup effort** as a main frustration and [44.1% named guilt or stress](https://odr.chalmers.se/bitstreams/d60ef9bd-44e6-4ed5-b574-ec99dee1fd3d/download) from missed tasks or broken streaks.

## Tabs work as memory, split view as comparison

**Tabs.** In a general survey of 400 people, 46.8% used tabs as short-term bookmarks and [45.0% as task reminders](https://acris.aalto.fi/ws/portalfiles/portal/107553048/SCI_Ma_etal_CHI_2023.pdf). ADHD users describe the same habit, including [needing the same order](https://news.ycombinator.com/item?id=46531492) to remember what a set was for. Silently removing a tab can therefore remove a reminder. In a week-long trial with 10 people overwhelmed by tabs, saving them as named task bundles made participants [confident about closing them](https://par.nsf.gov/servlets/purl/10358962). The trial had no control group.

InkMap should therefore reuse the current tab for ordinary clicks, jump to a note that is already open, keep titles readable, and leave pinned tabs alone. If a limit exists, it should move the least recently used tab to a visible list and offer Undo. It must never discard unsaved ink or text. **No source supports a best number of tabs.** About eight is a design guess, close to [VS Code's optional limit of 10](https://raw.githubusercontent.com/microsoft/vscode/main/src/vs/workbench/browser/workbench.contribution.ts).

**Split view.** A second pane earns its space when both sides serve one task, such as a source beside a note or a canvas beside its outline. An unrelated second pane could become the kind of distractor that holds attention, although nobody has tested this. Comments from ADHD users point both ways: one works in [two halves of a screen](https://dev.to/sapegin/how-i-stay-more-focused-with-adhd-1cen), while another describes a colleague who [needs a small single screen](https://news.ycombinator.com/item?id=35018328).

The second pane should open only on request. Each pane should keep its own history, and links should stay in their pane, [as Outline does](https://www.getoutline.com/changelog/split-view). The active pane needs a border plus a second cue. On a narrow screen, show one note with a one-tap switch to the other. Dragging must have a [non-drag alternative](https://www.w3.org/TR/WCAG22/) for splitting, resizing and reordering.

**Focus.** Hiding the interface and dimming text should be separate switches. Dimming should not apply to handwriting or canvas, where the surroundings are part of the content. The focus view should keep the note title, save state and a visible exit.

## Seven differences deserve a setting

Too many settings recreate the setup problem, so this list should stay short. All of these are design judgements. No data shows what share of ADHD users prefers each side.

| Setting | Suggested default | Why people differ |
|---|---|---|
| On start | Continue where I left off; alternatives are today's page or a blank page | General users split [45.5% to 45.8%](https://acris.aalto.fi/ws/portalfiles/portal/107553048/SCI_Ma_etal_CHI_2023.pdf) between continuing and starting fresh |
| Sidebars | Remember the last state; one key toggles them | Some [keep every tool visible](https://news.ycombinator.com/item?id=35017272); others are [overwhelmed by big lists](https://forum.obsidian.md/t/a-maintainable-second-braind-for-someone-with-adhd/36106?page=2) |
| Tab position | Top; side optional | ADHD users [disagree in the same thread](https://forums.opera.com/post/377412) |
| Tab limit | Soft, adjustable, can be turned off | Open tabs are clutter to some and reminders to others |
| Time display | Easy to hide; no sound | Some need time in view; constant change distracts others |
| Reminders | Only when requested | 33.8% wanted gentle ones; 26.5% were [frustrated by too many](https://odr.chalmers.se/bitstreams/d60ef9bd-44e6-4ed5-b574-ec99dee1fd3d/download) |
| Text dimming | Off | Almost no independent evidence either way |

Two presets, "calm" and "everything visible", could set most of these at once. Safe closing, stable positions and restored places should simply be how the app works, not options.

## Avoid guilt, surprise and unsupported claims

**Surprise** covers time-based tab archiving, panes that open by themselves, layouts that rearrange, and dialogs that must be dismissed. Phone alerts raised self-reported inattention in a [general student sample](https://interruptions.net/literature/Kushlev-CHI16.pdf), although the difference was only about 0.1 scale point.

**Guilt** covers red overdue piles, streaks, inbox counters that scold, and warnings about too many tabs. Use neutral wording and an easy "move to today or later". Some people do like forgiving streaks, so this is a default, not a universal rule.

**Unsupported claims** cover "ADHD fonts", bionic reading and dark mode as attention aids. Bionic reading showed [no significant reading-time benefit](https://doi.org/10.1016/j.actpsy.2024.104304) in a general sample. Offer ordinary, adjustable typography and follow the system theme. InkMap also cannot borrow results from digital programmes for adults with ADHD: those trials tested structured programmes, not a timer or checklist inside a notes app.

## Conclusion

The visibility conflict has a workable compromise: **hide the content but keep a trace of it**. A put-away tab stays in a named list, a closed sidebar keeps its button in the same place, and a paused split can be reopened. This could satisfy both camps, but it is a hypothesis.

InkMap can test it cheaply on its own user. Try one change at a time for a week or two, interrupt a real task, and note how long it takes to continue and whether anything was lost. W3C recommends [a similar interruption check](https://www.w3.org/TR/coga-usable/). For this app, that result should outweigh any ranking here, including this one.
