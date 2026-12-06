import dnsLesson from '../fixtures/scenes/dns-lesson.json'
import queueing from '../fixtures/scenes/queueing-poc.json'

// The scenes the lab can show, and the address for each.
export const LAB_SCENES = {
  queueing: { label: 'Queue lab', scene: queueing, href: '#/lab' },
  dns: { label: 'DNS lesson', scene: dnsLesson, href: '#/lab/dns' },
} as const

export type LabSceneName = keyof typeof LAB_SCENES
