import dnsLesson from '../fixtures/scenes/dns-lesson.json'
import latencyLesson from '../fixtures/scenes/latency-lesson.json'
import loadBalancerLesson from '../fixtures/scenes/load-balancer-lesson.json'
import quadratic from '../fixtures/scenes/quadratic-explorer.json'
import queueing from '../fixtures/scenes/queueing-poc.json'

// The scenes the lab can show, and the address for each.
export const LAB_SCENES = {
  queueing: { label: 'Queue lab', scene: queueing, href: '#/lab' },
  dns: { label: 'DNS lesson', scene: dnsLesson, href: '#/lab/dns' },
  balancer: { label: 'Load balancer lesson', scene: loadBalancerLesson, href: '#/lab/balancer' },
  quadratic: { label: 'Quadratic explorer', scene: quadratic, href: '#/lab/quadratic' },
  latency: { label: 'Latency lesson', scene: latencyLesson, href: '#/lab/latency' },
} as const

export type LabSceneName = keyof typeof LAB_SCENES
