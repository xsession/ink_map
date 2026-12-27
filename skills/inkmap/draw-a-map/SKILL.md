---
name: draw-a-map
description: Draw a mind map, an outline or a flow as cards and arrows on a note's canvas. Use when the user wants to see how things belong together.
---

# Draw a map on the canvas

1. Read the source with `note_read`. Choose 5 to 15 ideas. More than 20 cards cannot be taken in at a glance.
2. Make one card for the centre and one for each idea, with 1 to 8 words. Details belong on the page, not on a card.
3. One colour for one kind of thing: for example blue for the centre, ink for ideas, orange for open questions.
4. Arrows go from the general to the special, or from a step to the next one. Every card should be reachable from the first one.
5. Send everything in **one** call of `canvas_map`. InkMap places the cards beside what is already drawn; you give no positions.

```json
{"path": "Project", "cards": [{"key": "c", "text": "**Garden**", "colour": "blue"}, {"key": "a", "text": "Water: [[Pump]]"}, {"key": "b", "text": "Which soil?", "colour": "orange"}], "arrows": [{"from": "c", "to": "a"}, {"from": "c", "to": "b"}]}
```

A card can hold Markdown and links. To correct one card use `card_edit`, not a second map.
