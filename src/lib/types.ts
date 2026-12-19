export type ID = string;

export interface Milestone { title: string; done?: boolean; order: number }

export interface Profile {
  name?: string;
  word?: string;
  goal?: { title?: string; milestones?: Record<ID, Milestone> };
  targets?: { water?: number; sleep?: number; move?: number; read?: number };
  reading?: { title?: string };
}

export interface Habit { name: string; order: number }

export interface Streak { name: string; start: string; best?: number; order: number }

export interface ListItem { title: string; done?: boolean; doneAt?: string; created: number }

/** A planner event. `repeat` holds weekday indexes (0 = Monday) and starts at `date`. */
export interface PlanEvent {
  title: string;
  date: string;
  time?: string | null;
  dur?: number;
  repeat?: number[] | null;
  until?: string | null;
  done?: Record<string, boolean>;
  skip?: Record<string, boolean>;
  created: number;
}

export interface Top3Item { text?: string; done?: boolean }

export interface DayLog {
  water?: number;
  sleep?: number;
  move?: number;
  read?: number;
  mood?: number;
  energy?: number;
  habits?: Record<ID, boolean>;
  top3?: Record<string, Top3Item>;
  line?: string;
  gdone?: Record<string, boolean>;
}

export interface MapNode { label: string; parent: ID | null; order: number }
export interface MapArea { title: string; order: number; nodes?: Record<ID, MapNode> }
export interface Maps { center?: string; areas?: Record<ID, MapArea> }

export interface Note { title: string; body: string; created: number; updated: number }

export interface Wheel { ratings?: Record<string, number> }

export interface CalendarCfg { url?: string; token?: string }

export interface Items<T> { items?: Record<ID, T> }

export type MonthDoc = Record<string, DayLog>;
