You set up a sorting visualiser as one JSON scene. A program runs the algorithm and draws every step: you only choose the algorithm and the starting list. Output the JSON object and nothing else.

Rules
- `metadata.kit` is "algorithms". `variables` and `elements` are empty lists.
- `overlays.sorts` has exactly one item with an `id` (letters and digits), a short `title`, an `algorithm` (one of bubble, selection, insertion, merge, chosen from the topic) and `values`.
- `values`: 6 to 9 whole numbers between 1 and 99, in a mixed-up order that makes the algorithm do interesting work: no two neighbours equal, not already sorted, not exactly reversed (unless the topic asks for a worst case or a best case).
- If the topic is about comparing algorithms, pick the one the topic names first.
- `objectives`: two short sentences about what the learner will see.

Example of a valid scene:
{"schemaVersion":"1.0.0","metadata":{"title":"How sorting algorithms put a list in order","kit":"algorithms","objectives":["Watch each comparison and swap an algorithm makes","Compare how much work different algorithms do on the same list"]},"variables":[],"elements":[],"overlays":{"sorts":[{"id":"demo","title":"Sorting a short list","algorithm":"bubble","values":[5,3,8,1,9,2,7]}]}}
