import type { ApiResponse } from "@/types/api.types";
import type { User } from "@/types/user.types";
import type {
  AdminOrganizingClub,
  AdminOrganizingCommittee,
  OrganizingClubWrite,
  OrganizingCommitteeWrite,
  OrganizingQuery,
} from "@/types/organizing.types";
import { readSeasonDb, commitSeasonDb } from "@/mocks/seasonStore";
import { requireAdmin } from "@/mocks/store";
import type { MockOrganizingClub, MockOrganizingCommittee } from "@/mocks/seasonSeed";
import { ApiError } from "@/utils/errorHandler";

let sequence = 9800;
const newId = () => (sequence++).toString(16).padStart(24, "0");
const now = () => new Date().toISOString();
const fail = (status: number, message: string): never => {
  throw new ApiError(status, message, { errorCode: status === 409 ? "CONFLICT" : "RULE" });
};

const toClub = (item: MockOrganizingClub): AdminOrganizingClub => ({ ...item });
function toCommittee(item: MockOrganizingCommittee, users: User[]): AdminOrganizingCommittee {
  const user = users.find((record) => record._id === item.userRef);
  if (!user) return fail(409, "The user linked to this committee record no longer exists");
  return {
    _id: item._id,
    userRef: item.userRef,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      mobile: user.mobile,
      profilePic: user.profilePic,
    },
    designation: item.designation,
    displayOrder: item.displayOrder,
    status: item.status,
    notes: item.notes,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function paginate<T>(items: T[], query: OrganizingQuery) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const total = items.length;
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export const organizingPreviewRepository = {
  async getOrganizingClubs(query: OrganizingQuery = {}): Promise<ApiResponse<AdminOrganizingClub[]>> {
    requireAdmin();
    const db = readSeasonDb();
    let items = [...db.organizingClubs];
    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter((item) =>
        item.name.toLowerCase().includes(needle)
        || (item.description ?? "").toLowerCase().includes(needle)
        || (item.address ?? "").toLowerCase().includes(needle),
      );
    }
    if (query.status) items = items.filter((item) => item.status === query.status);
    items.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
    const pagination = paginate(items, query);
    const data = items.slice((pagination.page - 1) * pagination.limit, pagination.page * pagination.limit);
    return { success: true, message: "Organizing clubs loaded", data: data.map(toClub), pagination };
  },

  async createOrganizingClub(input: OrganizingClubWrite): Promise<ApiResponse<AdminOrganizingClub>> {
    requireAdmin();
    const db = readSeasonDb();
    const date = now();
    const item: MockOrganizingClub = {
      _id: newId(),
      name: input.name.trim(),
      logo: input.logo ?? null,
      description: input.description?.trim() || null,
      website: input.website?.trim() || null,
      email: input.email?.trim().toLowerCase() || null,
      mobile: input.mobile?.trim() || null,
      address: input.address?.trim() || null,
      displayOrder: input.displayOrder ?? 0,
      status: input.status ?? "active",
      notes: input.notes?.trim() || null,
      createdAt: date,
      updatedAt: date,
    };
    db.organizingClubs.push(item);
    commitSeasonDb(db);
    return { success: true, message: "Organizing club created", data: toClub(item) };
  },

  async updateOrganizingClub(id: string, input: Partial<OrganizingClubWrite>): Promise<ApiResponse<AdminOrganizingClub>> {
    requireAdmin();
    const db = readSeasonDb();
    const item = db.organizingClubs.find((record) => record._id === id);
    if (!item) return fail(404, "Organizing club not found");
    if (input.name !== undefined) item.name = input.name.trim();
    if (input.logo !== undefined) item.logo = input.logo;
    if (input.description !== undefined) item.description = input.description?.trim() || null;
    if (input.website !== undefined) item.website = input.website?.trim() || null;
    if (input.email !== undefined) item.email = input.email?.trim().toLowerCase() || null;
    if (input.mobile !== undefined) item.mobile = input.mobile?.trim() || null;
    if (input.address !== undefined) item.address = input.address?.trim() || null;
    if (input.displayOrder !== undefined) item.displayOrder = input.displayOrder;
    if (input.status !== undefined) item.status = input.status;
    if (input.notes !== undefined) item.notes = input.notes?.trim() || null;
    item.updatedAt = now();
    commitSeasonDb(db);
    return { success: true, message: "Organizing club updated", data: toClub(item) };
  },

  async deleteOrganizingClub(id: string): Promise<ApiResponse<null>> {
    requireAdmin();
    const db = readSeasonDb();
    const index = db.organizingClubs.findIndex((item) => item._id === id);
    if (index < 0) return fail(404, "Organizing club not found");
    if (db.organizingClubs[index].status !== "inactive") return fail(409, "Deactivate this organizing club before deleting it");
    db.organizingClubs.splice(index, 1);
    commitSeasonDb(db);
    return { success: true, message: "Organizing club deleted", data: null };
  },

  async getOrganizingCommittee(query: OrganizingQuery = {}): Promise<ApiResponse<AdminOrganizingCommittee[]>> {
    requireAdmin();
    const db = readSeasonDb();
    const users: User[] = db.users.map((user) => ({
      _id: user._id, name: user.name, email: user.email, mobile: user.mobile ?? null,
      username: user.username ?? null, role: user.role, profilePic: user.profilePic,
      emailVerified: false, status: user.status, lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt, updatedAt: user.updatedAt,
    }));
    let items = [...db.organizingCommittee];
    if (query.search?.trim()) {
      const needle = query.search.trim().toLowerCase();
      items = items.filter((item) => {
        const user = users.find((record) => record._id === item.userRef);
        return item.designation.toLowerCase().includes(needle)
          || (user?.name ?? "").toLowerCase().includes(needle)
          || (user?.email ?? "").toLowerCase().includes(needle)
          || (user?.mobile ?? "").includes(needle);
      });
    }
    if (query.status) items = items.filter((item) => item.status === query.status);
    items.sort((a, b) => a.displayOrder - b.displayOrder || (users.find((user) => user._id === a.userRef)?.name ?? "").localeCompare(users.find((user) => user._id === b.userRef)?.name ?? ""));
    const pagination = paginate(items, query);
    const data = items.slice((pagination.page - 1) * pagination.limit, pagination.page * pagination.limit);
    return { success: true, message: "Organizing committee loaded", data: data.map((item) => toCommittee(item, users)), pagination };
  },

  async createOrganizingCommittee(input: OrganizingCommitteeWrite): Promise<ApiResponse<AdminOrganizingCommittee>> {
    requireAdmin();
    const db = readSeasonDb();
    const user = db.users.find((record) => record._id === input.userRef);
    if (!user) return fail(404, "The selected user does not exist");
    if (user.status !== "active") return fail(409, "Blocked Users cannot be assigned to the organizing committee");
    if (db.organizingCommittee.some((record) => record.userRef === input.userRef)) {
      return fail(409, "This user is already an organizing committee member");
    }
    const date = now();
    const item: MockOrganizingCommittee = {
      _id: newId(), userRef: input.userRef, designation: input.designation.trim() || "Committee Member",
      displayOrder: input.displayOrder ?? 0, status: input.status ?? "active",
      notes: input.notes?.trim() || null, createdAt: date, updatedAt: date,
    };
    db.organizingCommittee.push(item);
    commitSeasonDb(db);
    const users: User[] = db.users.map((record) => ({
      _id: record._id, name: record.name, email: record.email, mobile: record.mobile ?? null,
      username: record.username ?? null, role: record.role, profilePic: record.profilePic,
      emailVerified: false, status: record.status, lastLoginAt: record.lastLoginAt,
      createdAt: record.createdAt, updatedAt: record.updatedAt,
    }));
    return { success: true, message: "Organizing committee member created", data: toCommittee(item, users) };
  },

  async updateOrganizingCommittee(id: string, input: Partial<OrganizingCommitteeWrite>): Promise<ApiResponse<AdminOrganizingCommittee>> {
    requireAdmin();
    const db = readSeasonDb();
    const item = db.organizingCommittee.find((record) => record._id === id);
    if (!item) return fail(404, "Organizing committee record not found");
    if (input.userRef !== undefined && input.userRef !== item.userRef) {
      const selectedUser = db.users.find((user) => user._id === input.userRef);
      if (!selectedUser) return fail(404, "The selected user does not exist");
      if (selectedUser.status !== "active") return fail(409, "Blocked Users cannot be assigned to the organizing committee");
      if (db.organizingCommittee.some((record) => record.userRef === input.userRef && record._id !== id)) {
        return fail(409, "This user is already an organizing committee member");
      }
      item.userRef = input.userRef;
    }
    if (input.designation !== undefined) item.designation = input.designation.trim();
    if (input.displayOrder !== undefined) item.displayOrder = input.displayOrder;
    if (input.status !== undefined) item.status = input.status;
    if (input.notes !== undefined) item.notes = input.notes?.trim() || null;
    item.updatedAt = now();
    commitSeasonDb(db);
    const users: User[] = db.users.map((record) => ({
      _id: record._id, name: record.name, email: record.email, mobile: record.mobile ?? null,
      username: record.username ?? null, role: record.role, profilePic: record.profilePic,
      emailVerified: false, status: record.status, lastLoginAt: record.lastLoginAt,
      createdAt: record.createdAt, updatedAt: record.updatedAt,
    }));
    return { success: true, message: "Organizing committee member updated", data: toCommittee(item, users) };
  },

  async deleteOrganizingCommittee(id: string): Promise<ApiResponse<null>> {
    requireAdmin();
    const db = readSeasonDb();
    const index = db.organizingCommittee.findIndex((item) => item._id === id);
    if (index < 0) return fail(404, "Organizing committee record not found");
    if (db.organizingCommittee[index].status !== "inactive") return fail(409, "Deactivate this committee record before deleting it");
    db.organizingCommittee.splice(index, 1);
    commitSeasonDb(db);
    return { success: true, message: "Organizing committee member deleted", data: null };
  },
};
