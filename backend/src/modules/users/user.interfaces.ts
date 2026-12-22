import type { UserEntity, SafeUserEntity } from "./user.types.js";
import type {
  AdminUserCreateDTO,
  AdminUserDTO,
  AuthenticatedUserDTO,
  CreateUserDto,
  RegisteredUserCreateDTO,
  UpdateMyProfileDto,
  UpdateUserDto,
  UserQueryDto,
  UserResponseDTO,
  UserListFilter,
} from "./user.dto.js";
import type { Asset } from "../../shared/types/common.types.js";

export interface IUserRepository {
  findUserByEmail(email: string): Promise<UserEntity | null>;
  findUserByMobile(mobile: string): Promise<UserEntity | null>;
  findUserByUsername(username: string): Promise<UserEntity | null>;
  findUserById(userId: string): Promise<SafeUserEntity | null>;
  findUsers(filter: UserListFilter, page: number, limit: number, options?: { excludeCommitteeMembers?: boolean }): Promise<{ items: SafeUserEntity[]; total: number }>;
  countActiveAdmins(): Promise<number>;
  markEmailVerified(email: string, verifiedAt: Date): Promise<UserEntity | null>;
  markBootstrapAdminEmailVerified(email: string, verifiedAt: Date): Promise<void>;
  ensureSuperAdminByEmail?(email: string): Promise<void>;
  updateLastLoginAt(userId: string, at: Date): Promise<void>;
  createAdminUser(data: AdminUserCreateDTO): Promise<SafeUserEntity>;
  createRegisteredUser(data: RegisteredUserCreateDTO): Promise<SafeUserEntity>;
  createUser(data: Omit<CreateUserDto, "password"> & { passwordHash: string; profilePic: Asset | null; initialPasswordSetupTokenHash: string; initialPasswordSetupExpiresAt: Date }): Promise<SafeUserEntity>;
  completeInitialPasswordSetup(tokenHash: string, passwordHash: string, now: Date): Promise<boolean>;
  updateUser(userId: string, data: Partial<{ name: string; email: string; mobile?: string | null; username?: string | null; passwordHash: string; emailVerified?: boolean; emailVerifiedAt?: Date | null; role: "user" | "admin"; profilePic: Asset | null; status: "active" | "blocked"; dateOfBirth?: Date }>): Promise<SafeUserEntity | null>;
  deleteUser(userId: string): Promise<boolean>;
  deleteUserIfUnreferenced(userId: string): Promise<boolean>;
  hasUserReferences?(userId: string): Promise<boolean>;
}

export interface IUserService {
  ensureSuperAdminAccount(): Promise<void>;
  createInitialAdmin(): Promise<void>;
  getAdminUserById(userId: string): Promise<AdminUserDTO>;
  getCurrentUserById(userId: string): Promise<AuthenticatedUserDTO>;
  listUsers(query: UserQueryDto): Promise<{ items: UserResponseDTO[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>;
  createUserByAdmin(input: CreateUserDto, actorIsSuperAdmin?: boolean): Promise<UserResponseDTO>;
  updateMyProfile(userId: string, input: UpdateMyProfileDto): Promise<UserResponseDTO>;
  updateUser(userId: string, input: UpdateUserDto, actorId: string, actorIsSuperAdmin?: boolean): Promise<UserResponseDTO>;
  updateUserStatus(userId: string, status: "active" | "blocked", actorId: string, actorIsSuperAdmin?: boolean): Promise<UserResponseDTO>;
  deleteUser(userId: string, actorId: string, actorIsSuperAdmin?: boolean): Promise<void>;
}

export interface IUserController {
  list: import("../../shared/types/common.types.js").ControllerMethod;
  createUserByAdmin: import("../../shared/types/common.types.js").ControllerMethod;
  updateMyProfile: import("../../shared/types/common.types.js").ControllerMethod;
  update: import("../../shared/types/common.types.js").ControllerMethod;
  updateStatus: import("../../shared/types/common.types.js").ControllerMethod;
  delete: import("../../shared/types/common.types.js").ControllerMethod;
}
