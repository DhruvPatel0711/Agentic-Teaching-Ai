import {
  AlertTriangle, BookOpen, Bell, Bot, Brain, Calculator, Check, Clock, Cloud, Code, Cpu, CreditCard, Database, FileText,
  FlaskConical, Gauge,
  Activity, Apple, Atom, Battery, Bird, Bone, Bug, Circle, CloudRain, CloudSun, Dna, Droplet, Droplets, Earth, Egg, Eye, Factory, Fish, Flame, Flower2, Heart, HeartPulse, Hexagon, Leaf, Lightbulb, Magnet, Microscope, Moon, Mountain, Orbit, Pill, Recycle, Rocket, Snowflake, Sparkles, Sprout, Sun, TestTube, Thermometer, TreePine, Utensils, Waves, Wheat, Wind, Globe, HardDrive, Key, Laptop, Layers, Lock, Mail, MessageSquare, Network, Package, Play, Router,
  Search, Send, Server, Settings, Shield, Smartphone, User, Users, Wifi, Wrench, X, Zap, type LucideIcon,
} from 'lucide-react'

/** The symbols a scene may put on a shape, by the names the scene format allows. */
export const GLYPHS: Record<string, LucideIcon> = {
  brain: Brain, database: Database, search: Search, code: Code, cpu: Cpu, server: Server, user: User, users: Users, cloud: Cloud,
  globe: Globe, lock: Lock, mail: Mail, 'file-text': FileText, gauge: Gauge, wrench: Wrench, shield: Shield, bell: Bell, key: Key,
  wifi: Wifi, zap: Zap, clock: Clock, bot: Bot, 'message-square': MessageSquare, network: Network, 'hard-drive': HardDrive,
  settings: Settings, check: Check, x: X, 'alert-triangle': AlertTriangle, play: Play, send: Send, layers: Layers, package: Package,
  'credit-card': CreditCard, smartphone: Smartphone, laptop: Laptop, router: Router, 'book-open': BookOpen,
  'flask-conical': FlaskConical, calculator: Calculator,
  // the natural world, for flat diagrams of processes and structures (biology, chemistry, earth science)
  leaf: Leaf, sun: Sun, droplet: Droplet, droplets: Droplets, sprout: Sprout, tree: TreePine, flower: Flower2, wind: Wind, waves: Waves, snowflake: Snowflake, thermometer: Thermometer, flame: Flame, atom: Atom, dna: Dna, microscope: Microscope, 'test-tube': TestTube, heart: Heart, 'heart-pulse': HeartPulse, bone: Bone, activity: Activity, apple: Apple, fish: Fish, bird: Bird, bug: Bug, mountain: Mountain, moon: Moon, earth: Earth, 'cloud-rain': CloudRain, 'cloud-sun': CloudSun, battery: Battery, magnet: Magnet, orbit: Orbit, recycle: Recycle, factory: Factory, pill: Pill, eye: Eye, sparkles: Sparkles, wheat: Wheat, egg: Egg, lightbulb: Lightbulb, rocket: Rocket, circle: Circle, hexagon: Hexagon, utensils: Utensils,
}
