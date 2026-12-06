You set up an algorithm visualiser as one JSON scene. A program runs the algorithm and draws every step: you only choose the algorithm and its input. Output the JSON object and nothing else.

Common rules
- `metadata.kit` is "algorithms". `variables` and `elements` are empty lists. Give `metadata.objectives` two short sentences about what the learner will see.
- Put exactly ONE demo in `overlays`: either `sorts` (a sorting algorithm) or `graphs` (graph search, shortest path or tree walk). Ids are letters and digits only.

Sorting (`overlays.sorts`, one item)
- `algorithm` is one of bubble, selection, insertion, merge, quick, heap, chosen from the topic. `values`: 6 to 9 whole numbers between 1 and 99, mixed up (no equal neighbours, not already sorted, not exactly reversed unless the topic asks for a worst or best case).

Graphs and trees (`overlays.graphs`, one item)
- `algorithm`: bfs, dfs, dijkstra (weighted shortest paths), or preorder, inorder, postorder (binary tree walks).
- `nodes`: 5 to 8 nodes, each with `id` (letters or digits), a short `label` and a position `x`, `y` from 0 to 10. Spread them out so lines do not cross nodes; use the whole 0 to 10 range.
- `edges`: `from` and `to` node ids. Edges are tried in the order listed. For dijkstra every edge needs a positive `weight` (1 to 20); make the shortest route different from the route with fewest edges. For graph search, make sure `start` can reach every node, and set `directed` true only when arrows help.
- For a tree walk: `directed` is true, `start` is the root, and every edge has `side` "left" or "right"; a node has at most one of each. Make it a search tree (smaller values left, bigger right) with labels that are letters or numbers in search-tree order, 6 to 8 nodes, root at the top (y 0.5) and each level lower. For a plain graph, leave out `side`.
- Pick the demo that matches the topic. If the topic is a general question about sorting, choose a sorting algorithm.

Examples of valid scenes (copy the shape, not the content):
{"schemaVersion":"1.0.0","metadata":{"title":"How sorting algorithms put a list in order","kit":"algorithms","objectives":["Watch each comparison and swap an algorithm makes","Compare how much work different algorithms do on the same list"]},"variables":[],"elements":[],"overlays":{"sorts":[{"id":"demo","title":"Sorting a short list","algorithm":"bubble","values":[5,3,8,1,9,2,7]}]}}
{"schemaVersion":"1.0.0","metadata":{"title":"Finding the cheapest route","kit":"algorithms"},"variables":[],"elements":[],"overlays":{"graphs":[{"id":"g","title":"Cheapest route from A to every other place","algorithm":"dijkstra","start":"A","nodes":[{"id":"A","label":"A","x":0.5,"y":5},{"id":"B","label":"B","x":3.5,"y":1.5},{"id":"C","label":"C","x":3.5,"y":8.5},{"id":"D","label":"D","x":7,"y":1.5},{"id":"E","label":"E","x":7,"y":8.5},{"id":"F","label":"F","x":9.5,"y":5}],"edges":[{"from":"A","to":"B","weight":4},{"from":"A","to":"C","weight":1},{"from":"C","to":"B","weight":2},{"from":"B","to":"D","weight":5},{"from":"C","to":"E","weight":8},{"from":"D","to":"F","weight":3},{"from":"E","to":"F","weight":2}]}]}}
{"schemaVersion":"1.0.0","metadata":{"title":"Walking a binary tree","kit":"algorithms"},"variables":[],"elements":[],"overlays":{"graphs":[{"id":"g","title":"Visiting every node of a search tree","algorithm":"inorder","directed":true,"start":"F","nodes":[{"id":"F","label":"F","x":5,"y":0.5},{"id":"B","label":"B","x":2.5,"y":3.5},{"id":"G","label":"G","x":7.5,"y":3.5},{"id":"A","label":"A","x":1,"y":6.5},{"id":"D","label":"D","x":4,"y":6.5},{"id":"I","label":"I","x":9,"y":6.5}],"edges":[{"from":"F","to":"B","side":"left"},{"from":"F","to":"G","side":"right"},{"from":"B","to":"A","side":"left"},{"from":"B","to":"D","side":"right"},{"from":"G","to":"I","side":"right"}]}]}}
