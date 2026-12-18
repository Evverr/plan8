export const operations = ['feedback', 'create', 'uploads', 'sync', 'history'] as const;
export type Operation = typeof operations[number];
export type Scope = Operation | 'all';
export type SwitchName = 'paused' | 'readOnly' | 'auto' | 'closed' | 'feedback' | 'create' | 'uploads';
export const defaults = { paused: false, closed: false, readOnly: false, auto: true, feedback: true, create: true, uploads: true };
export const limits = {
  feedback: [5, 1, 60], create: [10, 1, 100], uploads: [20, 1, 50], board: [50, 5, 100],
} as const; // initial, minimum, maximum. Rates per minute or sizes in MiB.
export type Quotas = Record<keyof typeof limits, number>;
export type Settings = Record<SwitchName, boolean>;
export type Block = { scope: Scope; until: number; reason: 'manual' | 'rate' | 'repeat' | 'size' | 'surge' };
export type Announcement = { id: string; text: string };
export type Status = {
  refused?: boolean; nickname?:string; announcement?: Announcement;
  id: string; admin: boolean; configured: boolean; settings: Settings; quotas: Quotas; blocks: Block[];
  board?: 'create' | 'size' | 'sync';
};
export type Visitor = {
  id: string; name: string; last: number; online?: boolean; activity: Partial<Record<Operation, number>>; blocks: Block[];
};
export const visitorsPerPage = 20;
export type VisitorQuery = {
  search:string; filter:'all'|'online'|'frozen'; sort:'recent'|'visits'|'bytes'; page:number;
};
export const tools = ['sticky','shape','text','mind','node','link','page','table','frame','task','formula',
  'ink','doodle','emoji','icon','image','audio','calendar','timeline','kanban','todo','code','object'] as const;
export type Tool = typeof tools[number];
export type Counters = Partial<Record<Tool | 'visits' | 'activeMs' | 'boards' | 'uploads' | 'bytes' | 'posts' | 'violations',number>>;
export type Activity = { first: number; lastAction: number; today: Counters; week: Counters; total: Counters };
export type Health = { cpu: number; memory: number; memoryLimit?: number; uptime: number; recent: number; level: 'green' | 'yellow' | 'red' };
export type Dashboard = {
  announcement?: Announcement; health: Health; visitorsToday: number; unread: number;
  largest: { id:string; bytes:number; creator?:string; creatorName?:string }[];
  counts: Record<VisitorQuery['filter'],number>; page:number; pages:number;
  surges: Block[]; settings: Settings; quotas: Quotas; visitors: Visitor[]; online: number;
  boards: number; active: number; bytes: number; today: number; denied: number;
  events: { at: number; id: string; name: string; scope: Scope; reason: Block['reason'] | 'resume' }[];
};
export const endpoint = '/__plan_access/';
export const MB = 1024 * 1024;
