/* Generated from scene.schema.json by scripts/gen-types.mjs. Do not edit; run npm run schema:types. */

/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "id".
 */
export type Id = string
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "element".
 */
export type Element = (Entity | Crowd | Queue)
/**
 * A literal number, or the id of a variable that supplies it.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "numberOrVariable".
 */
export type NumberOrVariable = (number | Id)
/**
 * Semantic categories, never colour alone.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "category".
 */
export type Category = ("success" | "information" | "warning" | "critical" | "neutral")

/**
 * A learning scene: what exists, what the simulation computes, and what the learner can change.
 */
export interface Scene {
schemaVersion: string
metadata: {
title: string
kit?: "systems"
/**
 * @maxItems 10
 */
objectives?: []|[string]|[string, string]|[string, string, string]|[string, string, string, string]|[string, string, string, string, string]|[string, string, string, string, string, string]|[string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string]|[string, string, string, string, string, string, string, string, string, string]
}
stage?: {
projection?: ("flat" | "isometric")
grid?: boolean
}
/**
 * @maxItems 200
 */
variables: Variable[]
simulation?: Simulation
/**
 * @maxItems 200
 */
elements: Element[]
/**
 * @maxItems 400
 */
relations?: Connector[]
overlays?: {
labels?: Label[]
statuses?: StatusBadge[]
metricCards?: MetricCard[]
gauges?: Gauge[]
charts?: Chart[]
controls?: Control[]
}
/**
 * @maxItems 20
 */
scenarios?: []|[Scenario]|[Scenario, Scenario]|[Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "variable".
 */
export interface Variable {
id: Id
type: ("number" | "integer" | "boolean")
initialValue: (number | boolean)
unit?: string
description?: string
/**
 * input: the learner may change it. derived: computed from other variables. output: written by the simulation.
 */
role?: ("input" | "derived" | "output")
constraints?: {
min?: number
max?: number
step?: number
}
/**
 * When an input may change: any time, only while paused, or only with a reset.
 */
mutable?: ("always" | "paused" | "reset")
expression?: string
history?: boolean
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "simulation".
 */
export interface Simulation {
model: "queue"
seed?: number
stepSeconds?: number
/**
 * Model parameter name -> variable id.
 */
params: {
[k: string]: Id
}
/**
 * Model output name -> variable id.
 */
outputs: {
[k: string]: Id
}
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "entity".
 */
export interface Entity {
id: Id
type: "entity"
variant: ("block" | "cylinder" | "machine")
label: string
icon?: string
position?: Position
/**
 * Variable whose value is shown as this entity's status.
 */
stateRef?: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "position".
 */
export interface Position {
x: number
y: number
z?: number
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "crowd".
 */
export interface Crowd {
id: Id
type: "crowd"
label: string
category?: ("human" | "customer" | "device" | "generic")
count: NumberOrVariable
representation?: ("repeated-icons" | "aggregate")
position?: Position
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "queue".
 */
export interface Queue {
id: Id
type: "queue"
label: string
discipline?: "fifo"
/**
 * Variable holding the number of waiting items.
 */
lengthRef: string
capacity: NumberOrVariable
position?: Position
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "connector".
 */
export interface Connector {
id: Id
source: Id
target: Id
direction?: ("directed" | "bidirectional" | "undirected")
geometry?: ("straight" | "curved" | "orthogonal")
label?: string
/**
 * Simulation event that sends a packet along this connector.
 */
flowOn?: ("arrival" | "start" | "departure" | "drop")
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "label".
 */
export interface Label {
id: Id
variant?: ("plain" | "value")
target: Id
text: string
valueRef?: Id
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "statusBadge".
 */
export interface StatusBadge {
id: Id
target?: Id
variableRef: Id
/**
 * @minItems 1
 */
thresholds: [Threshold, ...(Threshold)[]]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "threshold".
 */
export interface Threshold {
/**
 * Applies while value <= upTo (inclusive).
 */
upTo: number
category: Category
label?: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "metricCard".
 */
export interface MetricCard {
id: Id
label: string
variableRef: Id
format?: ("integer" | "decimal" | "percent" | "seconds")
precision?: number
thresholds?: Threshold[]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "gauge".
 */
export interface Gauge {
id: Id
label: string
variableRef: Id
variant?: "linear"
min: number
max: number
thresholds?: Threshold[]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "chart".
 */
export interface Chart {
id: Id
title: string
variant?: "line"
/**
 * @minItems 1
 * @maxItems 4
 */
series: [{
id: Id
label: string
variableRef: Id
}]|[{
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}]|[{
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}]|[{
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}, {
id: Id
label: string
variableRef: Id
}]
yMin?: number
yMax?: number
windowSeconds?: number
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "control".
 */
export interface Control {
id: Id
kind: ("slider" | "number" | "toggle" | "action" | "scenario")
label: string
/**
 * For slider, number and toggle: the input variable to change.
 */
variableRef?: string
/**
 * For kind "action": a simulation command.
 */
action?: ("start" | "pause" | "step" | "reset")
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "scenario".
 */
export interface Scenario {
id: Id
label: string
description?: string
/**
 * Input variable id -> its value in this scenario.
 */
values: {
[k: string]: number | boolean
}
}
