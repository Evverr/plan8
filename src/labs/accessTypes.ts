export const operations = ['feedback', 'create', 'uploads', 'sync', 'history'] as const;
export type Operation = typeof operations[number];
export type Scope = Operation | 'all';
export type SwitchName = 'paused' | 'readOnly' | 'auto' | 'feedback' | 'create' | 'uploads';
export const defaults = { paused: false, readOnly: false, auto: true, feedback: true, create: true, uploads: true };
export const limits = {
  feedback: [5, 1, 60], create: [10, 1, 100], uploads: [20, 1, 50], board: [50, 5, 100],
} as const; // initial, minimum, maximum. Rates per minute or sizes in MiB.
export type Quotas = Record<keyof typeof limits, number>;
export type Settings = Record<SwitchName, boolean>;
export type Block = { scope: Scope; until: number; reason: 'manual' | 'rate' | 'repeat' | 'size' | 'surge' };
export type Status = {
  id: string; admin: boolean; configured: boolean; settings: Settings; quotas: Quotas; blocks: Block[];
  board?: 'create' | 'size' | 'sync';
};
export type Visitor = {
  id: string; name: string; last: number; activity: Partial<Record<Operation, number>>; blocks: Block[];
};
export type Dashboard = {
  surges: Block[]; settings: Settings; quotas: Quotas; visitors: Visitor[]; online: number;
  boards: number; active: number; bytes: number; today: number; denied: number;
  events: { at: number; id: string; name: string; scope: Scope; reason: Block['reason'] | 'resume' }[];
};
export const endpoint = '/__plan_access/';
export const MB = 1024 * 1024;
