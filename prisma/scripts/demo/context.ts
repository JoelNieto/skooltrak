import type { Day } from './calendar';
import type { TermKey } from './fixtures';
import type { DemoCourse, DemoFamily, DemoGroup, DemoStudent, DemoTeacher, DemoUser, World } from './world';
import type { Rng } from './rng';

export interface Persona {
  who: string;
  email: string;
  role: string;
  story: string;
}

/** Shared state the simulation layers read and extend, in order. */
export interface Ctx {
  world: World;
  rng: Rng;
  /** The simulated "now": nothing after it happened yet. */
  cutoff: Date;
  cutoffDay: Day;
  domain: string;
  passwordHash: string;
  roleIds: Record<string, string>;
  orgId: string;
  schoolId: string;
  periods: Record<TermKey, { id: string; start: Day; end: Day; name: string }>;
  degrees: Record<'PRI' | 'PRE', string>;
  studyPlans: Map<number, string>;
  subjects: Map<string, string>;
  habitMetricIds: string[];
  teachers: Map<string, DemoTeacher>;
  groups: DemoGroup[];
  courses: DemoCourse[];
  students: DemoStudent[];
  families: DemoFamily[];
  admin: DemoUser;
  secretary: DemoUser;
  personas: Persona[];
  /** Object-storage keys of the placeholder files every upload points at. */
  placeholderFiles: Array<{ key: string; name: string; mimeType: string; size: number }>;
}

export const emailFor = (ctx: Pick<Ctx, 'domain'>, local: string) => `${local}@${ctx.domain}`.toLowerCase();
