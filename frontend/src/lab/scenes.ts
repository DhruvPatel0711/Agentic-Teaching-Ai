import dnsLesson from '../fixtures/scenes/dns-lesson.json'
import latencyLesson from '../fixtures/scenes/latency-lesson.json'
import loadBalancerLesson from '../fixtures/scenes/load-balancer-lesson.json'
import bubbleSort from '../fixtures/scenes/bubble-sort.json'
import line from '../fixtures/scenes/line-through-points.json'
import quadratic from '../fixtures/scenes/quadratic-explorer.json'
import graphBfs from '../fixtures/scenes/graph-bfs.json'
import graphDijkstra from '../fixtures/scenes/graph-dijkstra.json'
import treeInorder from '../fixtures/scenes/tree-inorder.json'
import sortingCost from '../fixtures/scenes/sorting-cost-lesson.json'
import queueing from '../fixtures/scenes/queueing-poc.json'
import sip from '../fixtures/scenes/sip-calculator.json'
import binomial from '../fixtures/scenes/binomial-probability.json'
import photosynthesis from '../fixtures/scenes/photosynthesis.json'

// The scenes the lab can show: an address, a name, a kit and one line saying what to try.
export const LAB_SCENES = {
  queueing: { label: 'Queue lab', kit: 'Systems', blurb: 'Change how fast customers arrive and how fast they are served, and watch a line grow, overflow and recover. A real simulation you can replay.', scene: queueing, href: '#/lab' },
  dns: { label: 'DNS lookup', kit: 'Systems', blurb: 'Follow one lookup from your browser to the server that knows the answer, with narrated steps.', scene: dnsLesson, href: '#/lab/dns' },
  balancer: { label: 'Load balancer', kit: 'Systems', blurb: 'See how one address shares work between servers, and what happens when one fails.', scene: loadBalancerLesson, href: '#/lab/balancer' },
  latency: { label: 'Latency and distance', kit: 'Systems', blurb: 'Why a far-away server feels slow, and how a nearby copy fixes it.', scene: latencyLesson, href: '#/lab/latency' },
  line: { label: 'Line through two points', kit: 'Mathematics', blurb: 'Type the coordinates of two points and read the slope, intercept and equation of the line through them.', scene: line, href: '#/lab/line' },
  quadratic: { label: 'Quadratic explorer', kit: 'Mathematics', blurb: 'Drag a, b and c and watch the parabola, its equation, roots and vertex change together.', scene: quadratic, href: '#/lab/quadratic' },
  photosynthesis: { label: 'Photosynthesis', kit: 'Science', blurb: 'What a leaf takes in, what it gives out, and how light ends up stored in sugar.', scene: photosynthesis, href: '#/lab/photosynthesis' },
  sip: { label: 'SIP calculator', kit: 'Mathematics', blurb: 'Put in a monthly amount, a return and the years, and see what it grows to and how much of that is growth.', scene: sip, href: '#/lab/sip' },
  binomial: { label: 'Chance of k successes', kit: 'Mathematics', blurb: 'How likely exactly k heads are in n tosses, or k wins in n tries, with the whole spread of chances.', scene: binomial, href: '#/lab/binomial' },
  sorting: { label: 'Sorting visualiser', kit: 'Algorithms', blurb: 'Six sorting algorithms run for real, step by step, with pseudocode, counters and predictions.', scene: bubbleSort, href: '#/lab/sorting' },
  graph: { label: 'Graph search', kit: 'Algorithms', blurb: 'Breadth-first and depth-first search on a small network, with the queue or call stack beside it.', scene: graphBfs, href: '#/lab/graph' },
  dijkstra: { label: 'Shortest path', kit: 'Algorithms', blurb: "Dijkstra's algorithm finds the cheapest route; predict which place it picks next.", scene: graphDijkstra, href: '#/lab/dijkstra' },
  tree: { label: 'Tree walk', kit: 'Algorithms', blurb: 'Visit every node of a binary search tree in pre-, in- or post-order.', scene: treeInorder, href: '#/lab/tree' },
  mixed: { label: 'Why sorting gets expensive', kit: 'Mixed', blurb: 'A narrated lesson that mixes a real sort, live numbers and a plot of how cost grows.', scene: sortingCost, href: '#/lab/mixed' },
} as const

export type LabSceneName = keyof typeof LAB_SCENES
