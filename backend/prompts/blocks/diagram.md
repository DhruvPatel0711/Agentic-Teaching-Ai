Block diagram (a flat picture of a natural process or structure)
- Every element is `type: "entity"`, `variant: "figure"`: a round badge with one `icon` that shows what it is: sun, leaf, droplet, droplets, cloud, cloud-rain, wind, flame, snowflake, waves, mountain, earth, moon, tree, sprout, flower, apple, wheat, fish, bird, bug, heart, heart-pulse, brain, bone, eye, dna, microscope, atom, test-tube, flask-conical, magnet, battery, zap, lightbulb, hexagon (a molecule), circle, sparkles, recycle, factory, utensils, egg. Pick the closest; never a computer symbol.
- `tone` gives meaning, the same for the same kind of thing: orange for energy (light, heat), blue for what goes in, green for what is made or comes out, purple for the place where it happens. Say so in `stage.legend`.
- `relations` are the movements: what flows where, each with a short `label` of 1 to 4 words (light energy, water, carbon dioxide, releases oxygen). A cycle may close back to its start.
- `zones` group the parts that sit inside something (inside the leaf, in the lungs, inside the cell); members must be element ids.
- Leave out `position`: the layout is automatic. Labels are plain words a learner knows, with the technical name in brackets once (glucose (sugar)).
- `stage`: `projection: "flat"`, `grid: false`, and the `legend`.
