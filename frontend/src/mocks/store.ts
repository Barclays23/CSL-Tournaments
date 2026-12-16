import type { AdminUser } from "@/types/auth.types";
import type { Asset } from "@/types/api.types";
import type { GoalType, MatchStage, MatchStatus, PenaltyShootout } from "@/types/match.types";
import type { PlayerStatus } from "@/types/player.types";
import type { Settings } from "@/types/settings.types";
import type { SponsorStatus } from "@/types/sponsor.types";
import type { TeamStatus } from "@/types/team.types";
import { ApiError } from "../utils/errorHandler.js";
import { createSeed } from "./seed.js";
import { resetSeasonPreviewData } from "./seasonStore.js";

export interface StoredPlayer {
  _id: string;
  __v: number;
  name: string;
  mobile: string | null;
  email: string | null;
  dateOfBirth: string | null;
  status: PlayerStatus;
  profilePic: Asset | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredManager {
  _id: string;
  name: string;
  mobile: string;
  email: string | null;
  dateOfBirth: string | null;
  role: string | null;
  profilePic: Asset | null;
  defaultTeamRef?: string | null;
  status: "active" | "inactive";
}

export interface StoredSponsor {
  _id: string;
  name: string;
  logo: Asset | null;
  tier: string | null;
  website: string | null;
  contactPerson: string | null;
  contactMobile: string | null;
  email: string | null;
  displayOrder: number;
  notes: string | null;
  status: SponsorStatus;
}

export interface StoredGoal {
  _id: string;
  scoringTeamRef: string;
  goalType: GoalType;
  scorerRef: string | null;
  ownGoalPlayerRef: string | null;
  createdAt: string;
}

export interface StoredMatch {
  _id: string;
  matchNo: string;
  stage: MatchStage;
  kickoffAt: string;
  venue: string | null;
  team1Ref: string;
  team2Ref: string;
  groupName: string | null;
  status: MatchStatus;
  goals: StoredGoal[];
  penaltyShootout: PenaltyShootout | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTeam {
  _id: string;
  name: string;
  shortName: string | null;
  logo: Asset | null;
  poster: Asset | null;
  description: string | null;
  status: TeamStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Database {
  settings: Settings;
  user: AdminUser;
  players: StoredPlayer[];
  teams: StoredTeam[];
  managers: StoredManager[];
  sponsors: StoredSponsor[];
  matches: StoredMatch[];
}

const DB_KEY = "csl-preview-db-v4";
const SESSION_KEY = "csl-preview-admin";

let memory: Database | null = null;

function loadStored() {
  if (memory) return memory;
  if (typeof window === "undefined") {
    memory = createSeed();
    return memory;
  }
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Database;
      memory = {
        ...stored,
        matches: (stored.matches ?? []).map((match) => ({
          ...match,
          goals: match.status === "scheduled" ? [] : match.goals ?? [],
        })),
        players: (stored.players ?? []).map((player) => ({
          _id: player._id, __v: player.__v ?? 0, name: player.name, mobile: player.mobile ?? null,
          email: player.email ?? null, dateOfBirth: player.dateOfBirth ?? null,
          status: player.status === "inactive" ? "inactive" : "active",
          profilePic: player.profilePic ?? null, notes: player.notes ?? null,
          createdAt: player.createdAt ?? new Date().toISOString(),
          updatedAt: player.updatedAt ?? new Date().toISOString(),
        })),
      };
      localStorage.setItem(DB_KEY, JSON.stringify(memory));
      return memory;
    }
  } catch {
    memory = null;
  }
  memory = createSeed();
  localStorage.setItem(DB_KEY, JSON.stringify(memory));
  return memory;
}

export function readDb() {
  return structuredClone(loadStored());
}

export function commit(db: Database) {
  memory = db;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new ApiError(422, "Preview storage is full. Remove a large image or reset the sample data.");
  }
}

export function resetPreviewData() {
  resetSeasonPreviewData();
  memory = createSeed();
  if (typeof window !== "undefined") {
    localStorage.setItem(DB_KEY, JSON.stringify(memory));
  }
  return memory;
}

export function readSession(): AdminUser | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AdminUser;
  } catch {
    return null;
  }
}

export function writeSession(user: AdminUser | null) {
  if (typeof window === "undefined") return;
  if (!user) sessionStorage.removeItem(SESSION_KEY);
  else sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function isAdmin() {
  const session = readSession();
  if (!session) return false;
  const user = loadStored().user;
  return user.status === "active" && session._id === user._id;
}

export function requireAdmin() {
  if (!isAdmin()) {
    throw new ApiError(401, "Admin login is required for this change", { errorCode: "UNAUTHORIZED" });
  }
}

export function uid(prefix: string) {
  const id = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 10);
  return `${prefix}-${id}`;
}
