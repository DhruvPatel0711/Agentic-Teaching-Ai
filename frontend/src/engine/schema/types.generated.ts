/* Generated from scene.schema.json by scripts/gen-types.mjs. Do not edit; run npm run schema:types. */

/**
 * A colour role, not a colour: neutral, green, orange, purple, blue or red. Use the same tone for the same kind of thing across the scene.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "tone".
 */
export type Tone = ("neutral" | "green" | "orange" | "purple" | "blue" | "red")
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
export type Action = (ShowAction | HideAction | HighlightAction | FlowAction | SetAction | NoteAction)

/**
 * A learning scene: what exists, what the simulation computes, and what the learner can change.
 */
export interface Scene {
schemaVersion: string
metadata: {
title: string
kit?: ("systems" | "mathematics" | "algorithms" | "science")
/**
 * @maxItems 10
 */
objectives?: string[]
}
stage?: {
projection?: ("flat" | "isometric")
grid?: boolean
/**
 * What each tone means in this scene.
 * 
 * @maxItems 6
 */
legend?: {
tone: Tone
label: string
}[]
/**
 * Degrees the scene is turned when it first appears.
 */
yaw?: number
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
graphs?: GraphPanel[]
/**
 * @maxItems 2
 */
arrays?: ArrayPanel[]
/**
 * @maxItems 4
 */
lists?: ListPanel[]
/**
 * @maxItems 1
 */
codes?: CodePanel[]
/**
 * @maxItems 1
 */
workCharts?: WorkChartPanel[]
}
/**
 * @maxItems 20
 */
scenarios?: Scenario[]
timeline?: Timeline
trace?: {
/**
 * sort: a sorting algorithm on a list of numbers. graph: a search, shortest path or tree walk on a graph panel.
 */
kind: ("sort" | "graph")
algorithm: ("bubble" | "selection" | "insertion" | "merge" | "quick" | "heap" | "bfs" | "dfs" | "dijkstra" | "preorder" | "inorder" | "postorder")
/**
 * For sort: the starting list. The learner can change it.
 * 
 * @minItems 2
 * @maxItems 16
 */
values?: number[]
/**
 * For graph: the id of the graph panel to run on.
 */
graph?: string
/**
 * Output variables that receive the running counts, so cards and gauges can show them.
 */
outputs?: {
comparisons?: Id
moves?: Id
}
}
/**
 * @maxItems 6
 */
zones?: Zone[]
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
/**
 * The shape: block (a plain box), machine (a taller box for a server or runtime), cylinder (a database or storage), monitor (a screen or tool), person (a user), cloud (an outside service), figure (a round badge with a large symbol, for parts of a natural process: a leaf, the sun, water, a cell).
 */
variant: ("block" | "cylinder" | "machine" | "monitor" | "person" | "cloud" | "figure")
label: string
/**
 * A small symbol drawn on the shape.
 */
icon?: ("brain" | "database" | "search" | "code" | "cpu" | "server" | "user" | "users" | "cloud" | "globe" | "lock" | "mail" | "file-text" | "gauge" | "wrench" | "shield" | "bell" | "key" | "wifi" | "zap" | "clock" | "bot" | "message-square" | "network" | "hard-drive" | "settings" | "check" | "x" | "alert-triangle" | "play" | "send" | "layers" | "package" | "credit-card" | "smartphone" | "laptop" | "router" | "book-open" | "flask-conical" | "calculator" | "leaf" | "sun" | "droplet" | "droplets" | "sprout" | "tree" | "flower" | "wind" | "waves" | "snowflake" | "thermometer" | "flame" | "atom" | "dna" | "microscope" | "test-tube" | "heart" | "heart-pulse" | "bone" | "activity" | "apple" | "fish" | "bird" | "bug" | "mountain" | "moon" | "earth" | "cloud-rain" | "cloud-sun" | "battery" | "magnet" | "orbit" | "recycle" | "factory" | "pill" | "eye" | "sparkles" | "wheat" | "egg" | "lightbulb" | "rocket" | "circle" | "hexagon" | "utensils")
position?: Position
/**
 * Variable whose value is shown as this entity's status.
 */
stateRef?: string
tone?: Tone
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
tone?: Tone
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
thresholds: Threshold[]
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
/**
 * money groups thousands, with the card's currency in front; integer and decimal group thousands too.
 */
format?: ("integer" | "decimal" | "percent" | "seconds" | "money")
precision?: number
/**
 * A money card's symbol, for example $, €, £ or ₹ (₹ groups as 12,34,567).
 */
currency?: string
thresholds?: Threshold[]
/**
 * hud puts the number on the drawing itself, top right, like a gauge on a dashboard.
 */
placement?: ("panel" | "hud")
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
series: {
id: Id
label: string
variableRef: Id
}[]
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
kind: ("slider" | "number" | "toggle" | "choice" | "point" | "action" | "scenario" | "algorithm" | "values")
label: string
/**
 * For slider, number, toggle and choice: the input variable to change.
 */
variableRef?: string
/**
 * For kind "action": a simulation command.
 */
action?: ("start" | "pause" | "step" | "reset")
/**
 * For kind "choice": the values the learner can pick, each a label and the number it sets.
 * 
 * @minItems 2
 * @maxItems 8
 */
options?: {
label: string
value: number
}[]
/**
 * For kind "point": the two input variables (x then y) the learner types a coordinate into.
 * 
 * @minItems 2
 * @maxItems 2
 */
variableRefs?: Id[]
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "plot".
 */
export interface Plot {
id: Id
title: string
xMin: NumberOrVariable
xMax: NumberOrVariable
yMin: NumberOrVariable
yMax: NumberOrVariable
/**
 * @minItems 1
 * @maxItems 4
 */
curves: Curve[]
/**
 * @maxItems 6
 */
points?: PlotPoint[]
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
xs: number[]
/**
 * The first column's name, for example Year; defaults to x.
 */
xLabel?: string
/**
 * How the values read; money uses currency.
 */
format?: ("decimal" | "integer" | "percent" | "money")
currency?: string
precision?: number
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "graphPanel".
 */
export interface GraphPanel {
id: Id
title: string
directed?: boolean
/**
 * The node a search starts from, or the root of a tree.
 */
start: string
/**
 * @minItems 2
 * @maxItems 12
 */
nodes: GraphNode[]
/**
 * @minItems 1
 * @maxItems 30
 */
edges: GraphEdge[]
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
 * A row of cells that shows the array of a trace model: values, which are being compared or moved, which are final.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "arrayPanel".
 */
export interface ArrayPanel {
id: Id
title: string
}
/**
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "listPanel".
 */
export interface ListPanel {
id: Id
title: string
/**
 * Which list of the trace model to show: queue or waiting (what comes next), calls (the call stack), tree (the recursion tree so far), visited (visit or output order).
 */
list: ("queue" | "waiting" | "calls" | "tree" | "visited")
}
/**
 * The pseudocode of the trace model with the running line marked.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "codePanel".
 */
export interface CodePanel {
id: Id
title: string
}
/**
 * How much work each sorting algorithm needs as the list grows.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "workChartPanel".
 */
export interface WorkChartPanel {
id: Id
title: string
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
steps: Step[]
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
actions: Action[]
/**
 * What this scene is for; shown as a small label.
 */
kind?: ("setup" | "concept" | "flow" | "problem" | "fix" | "result" | "recap")
/**
 * One boxed takeaway: idea (key idea), tip, or warning (watch out).
 */
callout?: {
tone: ("idea" | "tip" | "warning")
text: string
}
/**
 * Where the view goes when this step starts. The learner can still turn it.
 */
camera?: {
yaw?: number
tilt?: number
zoom?: number
/**
 * Elements to bring to the middle.
 * 
 * @maxItems 8
 */
focus?: Id[]
}
/**
 * How long the step stays up in guided mode if there is no voice; by default it follows the length of the narration.
 */
seconds?: number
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
targets: Id[]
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
targets: Id[]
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
targets: Id[]
effect?: ("outline" | "spotlight")
/**
 * A phrase from this step's narration. When read aloud, the action happens as the voice reaches the phrase; otherwise it happens as the step starts.
 */
cue?: string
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
/**
 * A phrase from this step's narration. When read aloud, the action happens as the voice reaches the phrase; otherwise it happens as the step starts.
 */
cue?: string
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
/**
 * Pin a small card to an element during this step only: a title and up to four short lines (a result, a request, a table row).
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "noteAction".
 */
export interface NoteAction {
type: "note"
target: Id
title?: string
/**
 * @maxItems 4
 */
lines?: string[]
tone?: Tone
cue?: string
}
/**
 * A dashed region on the ground around some elements (a platform, a network, a trust boundary). It appears once all its members are visible.
 * 
 * This interface was referenced by `Scene`'s JSON-Schema
 * via the `definition` "zone".
 */
export interface Zone {
id: Id
label: string
tone?: Tone
/**
 * @minItems 1
 * @maxItems 12
 */
members: Id[]
}
