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
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "action".
 */
export type Action = (ShowAction | HideAction | HighlightAction | FlowAction | SetAction)

/**
 * A learning scene: what exists, what the simulation computes, and what the learner can change.
 */
export interface Scene {
schemaVersion: string
metadata: {
title: string
kit?: ("systems" | "mathematics" | "algorithms")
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
plots?: Plot[]
equations?: Equation[]
tables?: ValueTable[]
/**
 * @maxItems 2
 */
sorts?: []|[SortDemo]|[SortDemo, SortDemo]
/**
 * @maxItems 1
 */
graphs?: []|[GraphDemo]
}
/**
 * @maxItems 20
 */
scenarios?: []|[Scenario]|[Scenario, Scenario]|[Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]|[Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario, Scenario]
timeline?: Timeline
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
 * via the `definition` "plot".
 */
export interface Plot {
id: Id
title: string
xMin: number
xMax: number
yMin: number
yMax: number
/**
 * @minItems 1
 * @maxItems 4
 */
curves: [Curve]|[Curve, Curve]|[Curve, Curve, Curve]|[Curve, Curve, Curve, Curve]
/**
 * @maxItems 6
 */
points?: []|[PlotPoint]|[PlotPoint, PlotPoint]|[PlotPoint, PlotPoint, PlotPoint]|[PlotPoint, PlotPoint, PlotPoint, PlotPoint]|[PlotPoint, PlotPoint, PlotPoint, PlotPoint, PlotPoint]|[PlotPoint, PlotPoint, PlotPoint, PlotPoint, PlotPoint, PlotPoint]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "curve".
 */
export interface Curve {
id: Id
label: string
/**
 * A formula in x and variable ids, e.g. a*x^2 + b*x + c. Allowed functions: sin cos tan exp ln sqrt abs min max; constants pi and e.
 */
expression: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "plotPoint".
 */
export interface PlotPoint {
id: Id
label: string
/**
 * Variable holding the point's x. If it is an input the learner can drag the point; if derived (a root, a vertex) it is a fixed marker.
 */
xRef: string
/**
 * The curve the point sits on.
 */
curve: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "equation".
 */
export interface Equation {
id: Id
label?: string
/**
 * LaTeX with {variableId} placeholders filled with live values, e.g. y = {a}x^2 + {b}x + {c}.
 */
template: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "valueTable".
 */
export interface ValueTable {
id: Id
title: string
curve: Id
/**
 * @minItems 1
 * @maxItems 15
 */
xs: [number]|[number, number]|[number, number, number]|[number, number, number, number]|[number, number, number, number, number]|[number, number, number, number, number, number]|[number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "sortDemo".
 */
export interface SortDemo {
id: Id
title: string
algorithm: ("bubble" | "selection" | "insertion" | "merge" | "quick" | "heap")
/**
 * The starting list. The learner can change it.
 * 
 * @minItems 2
 * @maxItems 16
 */
values: [number, number]|[number, number, number]|[number, number, number, number]|[number, number, number, number, number]|[number, number, number, number, number, number]|[number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]|[number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "graphDemo".
 */
export interface GraphDemo {
id: Id
title: string
algorithm: ("bfs" | "dfs" | "dijkstra" | "preorder" | "inorder" | "postorder")
directed?: boolean
/**
 * The node the algorithm starts from (the root of a tree).
 */
start: string
/**
 * @minItems 2
 * @maxItems 12
 */
nodes: [GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]|[GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode, GraphNode]
/**
 * @minItems 1
 * @maxItems 30
 */
edges: [GraphEdge, ...(GraphEdge)[]]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "graphNode".
 */
export interface GraphNode {
id: Id
label: string
x: number
y: number
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "graphEdge".
 */
export interface GraphEdge {
from: Id
to: Id
/**
 * Needed for Dijkstra.
 */
weight?: number
/**
 * Needed for tree traversals: which child this is.
 */
side?: ("left" | "right")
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
/**
 * A lesson: steps shown one after another. Without a timeline everything is visible at once. With one, everything starts hidden and steps reveal it.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "timeline".
 */
export interface Timeline {
/**
 * @minItems 1
 * @maxItems 30
 */
steps: [Step, ...(Step)[]]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "step".
 */
export interface Step {
id: Id
title?: string
/**
 * What is said and shown as text for this step.
 */
narration: string
/**
 * @maxItems 12
 */
actions: []|[Action]|[Action, Action]|[Action, Action, Action]|[Action, Action, Action, Action]|[Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action, Action, Action, Action, Action]|[Action, Action, Action, Action, Action, Action, Action, Action, Action, Action, Action, Action]
}
/**
 * Reveal elements, metric cards, gauges or charts. Connectors appear by themselves once both ends are visible.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "showAction".
 */
export interface ShowAction {
type: "show"
/**
 * @minItems 1
 * @maxItems 20
 */
targets: [Id]|[Id, Id]|[Id, Id, Id]|[Id, Id, Id, Id]|[Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "hideAction".
 */
export interface HideAction {
type: "hide"
/**
 * @minItems 1
 * @maxItems 20
 */
targets: [Id]|[Id, Id]|[Id, Id, Id]|[Id, Id, Id, Id]|[Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]
}
/**
 * Draw attention to elements during this step only.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "highlightAction".
 */
export interface HighlightAction {
type: "highlight"
/**
 * @minItems 1
 * @maxItems 20
 */
targets: [Id]|[Id, Id]|[Id, Id, Id]|[Id, Id, Id, Id]|[Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]|[Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id, Id]
effect?: ("outline" | "spotlight")
}
/**
 * Send packets along a connector when the step starts.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "flowAction".
 */
export interface FlowAction {
type: "flow"
connector: Id
count?: number
}
/**
 * Give an input variable a value from this step on.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "setAction".
 */
export interface SetAction {
type: "set"
variable: Id
value: (number | boolean)
}
