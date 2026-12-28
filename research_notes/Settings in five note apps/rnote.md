# Rnote settings

Checked 28 December 2026. Newest release: 0.14.2 (1 May 2026). The tables describe the development branch; what is not yet released is marked `unreleased`.

**78 settings: 37 rows in the settings panel, 7 switches in the menus, and 34 pen options.** The count takes each row, switch or group of alternatives as one option; the width presets, import and export dialogs and one-off menu actions are extra.

## How to read the tables

- Names come from the interface files. Pen options shown only as icons have no visible name there, so the name comes from the code.
- **Since:** found by comparing the interface files of 0.11.0 (July 2024), 0.12.0 (12 April 2025), 0.13.1 (9 September 2025), 0.14.2 and the development branch. `<2025` means it was already in 0.11.0.
- 0.13.0 came out on 6 September 2025 and is the version named for changes in that series.

Sources: [settings panel](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/ui/settingspanel.ui), [stored settings and defaults](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/app.gschema.xml.in), [releases](https://github.com/flxzt/rnote/releases).

## Settings panel

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| General | Autosave | Saves documents and drafts by itself | on/off / on | <2025 |
| General | Autosave Interval (secs) | Time between saves | 5-9999 / 120 | <2025 |
| General | Show Scrollbars | Scrollbars on the canvas | on/off / off | <2025 |
| General | Optimize for E-Paper Displays | Changes some interface parts and tool behaviour for e-paper | on/off / off | <2025 |
| General | Inertial Touch Scrolling | Canvas keeps gliding after a swipe; restart needed after turning it off | on/off / on | <2025 |
| General | Regular Cursor | Cursor when not drawing | Dot small, medium, large / medium | <2025 |
| General | Show Drawing Cursor | Shows a cursor while drawing | on/off / on | <2025 |
| General | Drawing Cursor | Cursor while drawing | Dot small, medium, large / small | <2025 |
| Page Format | Save as Preset, Restore From Preset (2 buttons) | Stores these values for new documents, or brings them back | buttons | 0.13 |
| Page Format | Format | Paper size | A6, A5, A4, A3, A2, US letter, US legal, Custom / A3 | <2025 |
| Page Format | Orientation | Paper direction | portrait, landscape / portrait | <2025 |
| Page Format | Width | Page width | number with px, mm, cm / 1123 px | <2025 |
| Page Format | Height | Page height | number with px, mm, cm / 1587 px | <2025 |
| Page Format | Dpi | Dots per inch | 1-5000 / 96 | <2025 |
| Page Format | Revert, Apply (1 row) | Page changes wait until applied | buttons | <2025 |
| Document | Save as Preset, Restore From Preset (2 buttons) | As above, for this group | buttons | 0.13 |
| Document | Document Layout | How the document grows | Fixed Size, Continuous Vertical, Semi Infinite, Infinite / Infinite | <2025 |
| Document | Show Format Borders | Lines at page edges | on/off / on | <2025; moved here from a menu in 0.13 |
| Document | Format Border Color | Colour of those lines | colour | <2025 |
| Document | Color | Background colour | colour / white | <2025 |
| Document | Pattern | Background pattern | None, Lines, Grid, Dots, Isometric Grid, Isometric Dots / Dots | <2025 |
| Document | Pattern Color | Colour of the pattern | colour / light blue | <2025 |
| Document | Pattern Width | Horizontal spacing | number with px, mm, cm / 32 px | <2025 |
| Document | Pattern Height | Vertical spacing | number with px, mm, cm / 32 px | <2025 |
| Document | Show Origin Indicator | Marks the start point | on/off / on | <2025; moved here from a menu in 0.13 |
| Document | Invert Color Brightness | Swaps light and dark of background and pattern | button | <2025 |
| Button Shortcuts | Stylus Primary Button Action | Tool and mode for this button | tool + mode / Eraser, Temporary | <2025 |
| Button Shortcuts | Stylus Secondary Button Action | same | Selector, Temporary | <2025 |
| Button Shortcuts | Mouse Secondary Button Action | same | Shaper, Temporary | <2025 |
| Button Shortcuts | Touch Two-Finger Long-Press Action | same | Eraser, Toggle | <2025 |
| Button Shortcuts | Keyboard Ctrl-Space Action | same | Tools, Toggle | <2025 |
| Button Shortcuts | Drawing Pad Button 1 Action | same | Brush, Permanent | <2025 |
| Button Shortcuts | Drawing Pad Button 2 Action | same | Shaper, Permanent | <2025 |
| Button Shortcuts | Drawing Pad Button 3 Action | same | Typewriter, Permanent | <2025 |
| Button Shortcuts | Drawing Pad Button 4 Action | same | Eraser, Permanent | <2025 |
| Stylus pen modes | Tool for the pen action | Which tool the pen tip uses, and whether that is locked | tool, lock / Brush, not locked | unreleased |
| Stylus pen modes | Tool for the eraser action | The same for the eraser end | tool, lock / Eraser, locked | unreleased |

In Button Shortcuts the tools are Brush, Shaper, Typewriter, Eraser, Selector and Tools. The modes are Temporary, Permanent, Toggle and Disabled. Defaults: [shortcuts](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/pens/shortcuts.rs), [page format](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/document/format.rs), [background](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/document/background.rs).

## Switches in the menus

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Canvas menu | Snap Positions | Snaps to the pattern; shapes follow it since 0.13 | on/off / off | <2025 |
| Canvas menu | Respect Borders When Pasting | Fits pasted content to the page | on/off / off | <2025 |
| Canvas menu | Pen Sounds | Plays pen and typewriter sounds | on/off / off | <2025 |
| Canvas menu | Draw With Touch Input | Fingers draw instead of moving the canvas | on/off / off | <2025 |
| Canvas menu | Block Pinch to Zoom | Ignores pinch gestures | on/off / off | <2025 |
| App menu | Color Scheme | Look of the app | Use System Colors, Light, Dark / System | <2025 |
| App menu | Right-handed or left-handed (icons) | Side on which the tools sit | right, left / right | <2025 |

The canvas menu also has zoom buttons, Return to Origin Page and Clear Document. A Developer Menu, for debugging, appears with Developer Mode. Sources: [canvas menu](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/ui/canvasmenu.ui), [app menu](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/ui/appmenu.ui).

## Pen options

These sit in the pen sidebar beside the canvas, not in the settings panel.

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Brush | Style | Kind of stroke; Marker strokes go on a highlighter layer | Solid, Marker, Textured / Solid | <2025; as direct buttons: unreleased |
| Brush | Stroke width | One width and three preset buttons | 0.1-500; presets 2, 6, 12 | <2025 |
| Brush | Path Modelling | How raw input is smoothed | Simple, Curved, Modeled / Modeled | <2025 |
| Brush, Solid Style | Pressure Curve | How pressure changes width | Constant, Linear, Square root, Cubic root, Quadratic Parabola, Cubic Parabola / Linear | <2025 |
| Brush, Textured Style | Density | Dots per 10x10 area | number / 5 | <2025 |
| Brush, Textured Style | Stroke Dots Position Distribution | Spread of the dots | Uniform, Normal, Exponential, Reverse Exponential / Normal | <2025 |
| Shaper | Shape Builders | Shape to draw | Line, Arrow, Rectangle, Grid, 2D, 3D and quadrant coordinate systems, Ellipse, Ellipse by foci, Quadratic and Cubic Bézier, Polyline, Polygon / Line | <2025 |
| Shaper | Style | Clean or hand-drawn look | Smooth, Rough / Smooth | <2025; as direct buttons: unreleased |
| Shaper | Stroke width | One width and three presets | 0.1-500; presets 2, 6, 12 | <2025 |
| Shaper, Highlighting | Highlight-Mode | Fades the active colour | on/off / off | 0.13 |
| Shaper, Highlighting | Highlight-Opacity | Strength of the fade | 0-100% / 45% in the code | 0.13 |
| Shaper, Smooth Style | Line Cap | Line ends | Straight, Round / Straight | 0.13 |
| Shaper, Smooth Style | Line Style | Line pattern | Solid, Dotted, Dashed (narrow), Dashed (equidistant), Dashed (wide) / Solid | 0.13 |
| Shaper, Rough Style | Fill Style | Fill pattern | Solid, Hachure, Zig-Zag, Zig-Zag Line, Crosshatch, Dots, Dashed / Hachure | <2025 |
| Shaper, Rough Style | Hachure Angle | Angle of the fill lines | -180 to 180 / -41 degrees | <2025 |
| Shaper, Constraints | Enabled | Keeps shapes to ratios; hold Ctrl to switch for a moment | on/off / off | <2025 |
| Shaper, Constraints | 1:1 | Allowed ratio | on/off / on | <2025 |
| Shaper, Constraints | 3:2 | Allowed ratio | on/off / off | <2025 |
| Shaper, Constraints | Golden Ratio (1:1.618) | Allowed ratio | on/off / off | <2025 |
| Typewriter | Font Chooser | Font | system fonts / serif | <2025 |
| Typewriter | Font size | Text size | 1-512 / 32 | <2025 |
| Typewriter | Bold, Italic, Underline, Strikethrough (4 buttons) | Format the selected text | on/off; Reset clears them | <2025; Ctrl+B, I, U: 0.14 |
| Typewriter | Alignment | Text alignment | Start, Center, End, Fill / Start | <2025 |
| Typewriter | Emoji chooser | Inserts an emoji | - | <2025 |
| Eraser | Style | Remove whole strokes, or only the touched part | Trash colliding strokes, Split colliding strokes / Trash | <2025 |
| Eraser | Width | One width and three presets | 1-500 / 12; presets 4, 9, 24 | <2025 |
| Selector | Style | How to select | Polygon, Rectangle, Single, Intersecting path / Rectangle | <2025 |
| Selector | Lock aspect ratio when resizing | Keeps proportions | on/off / off | <2025 |
| Tools | Tool | What the tool does | Vertical space, Move view, Zoom, Laser / Vertical space | Laser: 0.12; rest <2025 |
| Tools, Vertical space | Limit movement to Vertical Page Borders | Only selects content inside or below the page, not to its left or right | on/off / off | 0.12 |
| Tools, Vertical space | Limit movement to Horizontal Page Borders | Only selects content between the pointer and the next page border below | on/off / off | 0.12 |
| Colour bar | Stroke colour | Shared by the pens | colour / black | <2025 |
| Colour bar | Fill colour | Shared by the pens | colour / transparent | <2025 |
| Colour bar | 9 palette colours | Editable quick colours | black, white, transparent, 2 blues, green, yellow, orange, red | <2025 |

The selector also has buttons for select all, deselect all, invert colour, duplicate and delete. Sources: [sidebar pages](https://github.com/flxzt/rnote/tree/main/crates/rnote-ui/data/ui/penssidebar), [pen defaults](https://github.com/flxzt/rnote/tree/main/crates/rnote-engine/src/pens/pensconfig), [shape list](https://github.com/flxzt/rnote/blob/main/crates/rnote-compose/src/builders/mod.rs).

## Options in the import and export dialogs

The app stores these choices as well.

| Dialog | Options and defaults |
|---|---|
| Export Document | With Background (on), With Pattern (on), Optimize for Printing (off), Export Format: Svg, Pdf, Xopp (Pdf), Page Order: Horizontal First, Vertical First |
| Export Document Pages | The same, with Svg, Png, Jpeg (Svg), file name stem, Bitmap Scale-Factor 0.1-10 (1.8), Jpeg Quality 1-100 (85) |
| Export Selection | Background (on), Pattern (off), Printing (off), Svg, Png, Jpeg (Svg), Scale-Factor (1.8), Jpeg Quality (85), Margin 0-1000 (12) |
| Import Pdf | Start Page, End Page, Adjust Document (off), Page Width 1-100% (50), Page Spacing: Continuous, One per Document Page (Continuous), Pages Type: Vector, Bitmap (Vector), Bitmap Scale-Factor (1.8) |
| Import Xournal++ File | DPI 1-10000 (96) |
| Edit Workspace | Name, Icon, Color, Directory |

Sources: [export](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/engine/export.rs), [import](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/engine/import.rs).

## Keyboard shortcuts

There is a window that lists them (Ctrl+?), but they cannot be changed. Only the button shortcuts above can. Ctrl+1 to 6 choose the pens and Ctrl+Alt+1 to 9 the colours ([list](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/ui/shortcuts.ui)).

## How the settings screen is organised

- One scrolling panel beside the canvas, so changes to paper and pattern show at once. Groups: General, Page Format, Document, Button Shortcuts and, unreleased, Stylus pen modes.
- Most rows have a title and one line of explanation.
- Page Format is the only group with Revert and Apply.
- No search box and no per-setting reset in the panel file.
- Settings live in three places: this panel, the canvas and app menus, and the pen sidebar.

## Scope: per app or per document

- **Per document:** the Page Format and Document groups are saved in the file. Since 0.13, one preset can be saved and restored for them.
- **Per app on this device:** everything else. No sync between devices and no profiles were found in the source.
- **Per workspace:** only name, icon, colour and folder.

Source: [document settings](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/document/config.rs), [app settings](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/engine/config.rs).

## What users say

Based on open GitHub issues with their reaction counts on 28 December 2026. Little praise about settings was found, and Reddit could not be read, so this leans towards complaints.

**Missed**
- Changing all keyboard shortcuts: 36 reactions, the top settings request ([590](https://github.com/flxzt/rnote/issues/590)).
- More actions for pen buttons and gestures, such as undo: 7 ([865](https://github.com/flxzt/rnote/issues/865)).
- More e-paper improvements: 11 ([658](https://github.com/flxzt/rnote/issues/658)).
- Several document presets, or one per notebook. There is only one ([996](https://github.com/flxzt/rnote/issues/996), [1508](https://github.com/flxzt/rnote/issues/1508)); also new-file templates ([1160](https://github.com/flxzt/rnote/issues/1160)).
- A colour remembered per brush style, so the marker stays yellow ([1397](https://github.com/flxzt/rnote/issues/1397)).
- Finer touch control, such as one finger to erase ([1382](https://github.com/flxzt/rnote/issues/1382)).
- Bigger icons and buttons, by a slider ([1911](https://github.com/flxzt/rnote/issues/1911)).

**Complained about**
- It is unclear which physical button a row stands for. The request is to light up the row when the button is pressed ([1373](https://github.com/flxzt/rnote/issues/1373)).
- Buttons that do not do what was set ([1565](https://github.com/flxzt/rnote/issues/1565)), and pressure being ignored on some tablets ([194](https://github.com/flxzt/rnote/issues/194)).
- Scrolling that starts by accident while writing ([1246](https://github.com/flxzt/rnote/issues/1246)).
- Three separate toolbars, so the hand travels far to change a tool's settings ([Hacker News, 2023](https://news.ycombinator.com/item?id=38105971)).

**Praised**
- The author of 1382 calls the touch controls "pretty well designed", and the author of 1246 is impressed by palm rejection, while both ask for more.

## Confirmed, inferred, not checked

- **Confirmed in source:** names, choices, defaults and versions, except where noted.
- **Inferred:** names of icon-only options; the short explanations of menu switches, which have no description; "per app" for everything not stored in the document.
- **Unclear:** the interface file starts Highlight-Opacity at 50 and Hachure Angle at 90, but the pen code uses 45% and -41 degrees. The code's values are given.
- **Not checked:** the running app, the Mac build, and exactly what the e-paper switch changes.
