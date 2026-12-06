import {
  AlertTriangle, BookOpen, Bell, Bot, Brain, Calculator, Check, Clock, Cloud, Code, Cpu, CreditCard, Database, FileText,
  FlaskConical, Gauge, Globe, HardDrive, Key, Laptop, Layers, Lock, Mail, MessageSquare, Network, Package, Play, Router,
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
}
