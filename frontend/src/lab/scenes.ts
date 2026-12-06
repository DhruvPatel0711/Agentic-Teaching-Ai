import dnsLesson from '../fixtures/scenes/dns-lesson.json'
import latencyLesson from '../fixtures/scenes/latency-lesson.json'
import loadBalancerLesson from '../fixtures/scenes/load-balancer-lesson.json'
import bubbleSort from '../fixtures/scenes/bubble-sort.json'
import quadratic from '../fixtures/scenes/quadratic-explorer.json'
import graphBfs from '../fixtures/scenes/graph-bfs.json'
import graphDijkstra from '../fixtures/scenes/graph-dijkstra.json'
import treeInorder from '../fixtures/scenes/tree-inorder.json'
import sortingCost from '../fixtures/scenes/sorting-cost-lesson.json'
import queueing from '../fixtures/scenes/queueing-poc.json'

// The scenes the lab can show, and the address for each.
export const LAB_SCENES = {
  queueing: { label: 'Queue lab', scene: queueing, href: '#/lab' },
  dns: { label: 'DNS lesson', scene: dnsLesson, href: '#/lab/dns' },
  balancer: { label: 'Load balancer lesson', scene: loadBalancerLesson, href: '#/lab/balancer' },
  quadratic: { label: 'Quadratic explorer', scene: quadratic, href: '#/lab/quadratic' },
  sorting: { label: 'Sorting visualiser', scene: bubbleSort, href: '#/lab/sorting' },
  graph: { label: 'Graph search', scene: graphBfs, href: '#/lab/graph' },
  dijkstra: { label: 'Shortest path', scene: graphDijkstra, href: '#/lab/dijkstra' },
  tree: { label: 'Tree walk', scene: treeInorder, href: '#/lab/tree' },
  mixed: { label: 'Mixed: lesson + sort + plot', scene: sortingCost, href: '#/lab/mixed' },
  latency: { label: 'Latency lesson', scene: latencyLesson, href: '#/lab/latency' },
} as const

export type LabSceneName = keyof typeof LAB_SCENES
