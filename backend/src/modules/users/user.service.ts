import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";
import { normalizeEmail } from "../../shared/utils/normalizeInput.js";
import type { IUserRepository, IUserService } from "./user.interfaces.js";
import type { AdminUserDTO, AuthenticatedUserDTO, CreateUserDto, UpdateUserDto, UserListFilter, UserQueryDto, UserResponseDTO } from "./user.dto.js";
import type { SafeUserEntity, UserRole, UserStatus } from "./user.types.js";
import { EmailService } from "../auth/email.service.js";




export class UserService implements IUserService {
  constructor(private readonly _userRepository: IUserRepository, private readonly _emailService: EmailService) {}

  async ensureSuperAdminAccount(): Promise<void> {
    await this._userRepository.ensureSuperAdminByEmail?.("itsemesajeer@gmail.com");
  }

  async createInitialAdmin(): Promise<void> {
    await this.ensureSuperAdminAccount();
    if (!appConfig.ADMIN_EMAIL || !appConfig.ADMIN_PASSWORD) {
      console.warn("ADMIN_EMAIL/ADMIN_PASSWORD not set; skipping admin seed");
      return;
    }
    const email = normalizeEmail(appConfig.ADMIN_EMAIL)!;
    const mobile = appConfig.ADMIN_MOBILE.trim().replace(/^\+?91(?=\d{10}$)/, "") || undefined;
    const username = appConfig.ADMIN_USERNAME?.trim().toLowerCase() || undefined;
    const existingBootstrapAccount = await this._userRepository.findUserByEmail(email);
    if (existingBootstrapAccount) {
      if (existingBootstrapAccount.role !== "admin") {
        throw new AppError(
          "The configured bootstrap email already belongs to a non-administrator account.",
          409,
          "BOOTSTRAP_ADMIN_EMAIL_CONFLICT",
        );
      }
      // Repair only the account matching the configured bootstrap email. This is
      // safe to run repeatedly and does not verify other administrator accounts.
      await this._userRepository.markBootstrapAdminEmailVerified(email, new Date());
      console.log("Existing bootstrap administrator verification checked");
      return;
    }
    if (username && await this._userRepository.findUserByUsername(username)) {
      throw new AppError(`Seed aborted: username "${username}" is already taken`, 409, "USERNAME_CONFLICT");
    }
    if (mobile && await this._userRepository.findUserByMobile(mobile)) {
      throw new AppError("Seed aborted: mobile is already registered", 409, "MOBILE_CONFLICT");
    }
    const passwordHash = await bcrypt.hash(appConfig.ADMIN_PASSWORD, 12);
    await this._userRepository.createAdminUser({
      name: appConfig.ADMIN_NAME.trim(), email, passwordHash,
      ...(mobile ? { mobile } : {}), ...(username ? { username } : {}),
    });
    await this.ensureSuperAdminAccount();
    console.log("Administrator account created");
  }

  async getAdminUserById(userId: string): Promise<AdminUserDTO> {
    const user = await this.getCurrentUserById(userId);
    if (user.role !== "admin") throw new AppError("Administrator privileges required", 403, "FORBIDDEN");
    return user;
  }

  async getCurrentUserById(userId: string): Promise<AuthenticatedUserDTO> {
    this.ensureId(userId);
    const user = await this._userRepository.findUserById(userId);
    if (!user) throw new AppError("User account not found", 404, "USER_NOT_FOUND");
    if (user.status !== "active") throw new AppError("User account is blocked", 403, "ACCOUNT_INACTIVE");
    return this.mapAuthUser(user);
  }

  async listUsers(query: UserQueryDto) {
    const filter: UserListFilter = {};
    if (query.role) filter.role = query.role;
    if (query.status) filter.status = query.status;
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
        { username: { $regex: escaped, $options: "i" } },
        { mobile: { $regex: escaped, $options: "i" } },
      ];
    }
    const result = await this._userRepository.findUsers(filter, query.page, query.limit, {
      excludeCommitteeMembers: query.availableForCommittee === true,
    });
    return {
      items: result.items.map((user) => this.mapUser(user)),
      pagination: { page: query.page, limit: query.limit, total: result.total, totalPages: Math.ceil(result.total / query.limit) },
    };
  }

  async createUserByAdmin(input: CreateUserDto, actorIsSuperAdmin = false): Promise<UserResponseDTO> {
    if (input.role === "admin" && !actorIsSuperAdmin) {
      throw new AppError("Only the super admin can create users with the administrator role.", 403, "SUPER_ADMIN_REQUIRED");
    }
    const email = normalizeEmail(input.email)!;
    const username = input.username?.trim().toLowerCase() || null;
    const mobile = input.mobile?.trim().replace(/^\+?91(?=\d{10}$)/, "") || null;
    await this.assertUnique(email, mobile, username);
    this._emailService.assertConfigured();
    const setupToken = randomBytes(32).toString("base64url");
    const setupTokenHash = createHash("sha256").update(setupToken).digest("hex");
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 12);
    let created: SafeUserEntity | null = null;
    try {
      created = await this._userRepository.createUser({
        name: input.name.trim(), email, mobile, dateOfBirth: input.dateOfBirth, username, passwordHash,
        role: input.role ?? "user", status: input.status ?? "active", profilePic: input.profilePic ?? null,
        initialPasswordSetupTokenHash: setupTokenHash,
        initialPasswordSetupExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      const setupUrl = new URL("/set-password", appConfig.CLIENT_URL);
      setupUrl.searchParams.set("token", setupToken);
      await this._emailService.sendWelcomeEmail(created.email, created.name, setupUrl.toString());
      return this.mapUser(created);
    } catch (error) {
      if (created) await this._userRepository.deleteUser(String(created._id)).catch(() => false);
      if (error instanceof AppError) throw error;
      this.rethrowDuplicate(error);
    }
  }

  async updateMyProfile(userId: string, input: import("./user.dto.js").UpdateMyProfileDto): Promise<UserResponseDTO> {
    this.ensureId(userId);
    const existing = await this._userRepository.findUserById(userId);
    if (!existing) throw new AppError("User account not found", 404, "USER_NOT_FOUND");
    const email = normalizeEmail(input.email)!;
    const mobile = input.mobile.trim().replace(/^\+?91(?=\d{10}$)/, "");
    const emailChanged = email !== existing.email;
    const mobileChanged = mobile !== existing.mobile;
    if (emailChanged || mobileChanged) {
      await this.assertUnique(emailChanged ? email : "", mobileChanged ? mobile : null, null, userId);
    }

    const update: Partial<{
      name: string;
      email: string;
      emailVerified: boolean;
      emailVerifiedAt: Date | null;
      mobile: string;
      dateOfBirth: Date;
      profilePic: import("../../shared/types/common.types.js").Asset | null;
    }> = {
      name: input.name.trim(),
      mobile,
      dateOfBirth: input.dateOfBirth,
    };
    if (emailChanged) {
      update.email = email;
      update.emailVerified = false;
      update.emailVerifiedAt = null;
    }
    if (input.profilePic !== undefined) update.profilePic = input.profilePic;
    try {
      const updated = await this._userRepository.updateUser(userId, update);
      if (!updated) throw new AppError("User account not found", 404, "USER_NOT_FOUND");
      return this.mapUser(updated);
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  async updateUser(userId: string, input: UpdateUserDto, actorId: string, actorIsSuperAdmin = false): Promise<UserResponseDTO> {
    this.ensureId(userId);
    const existing = await this._userRepository.findUserById(userId);
    if (!existing) throw new AppError("User not found", 404, "USER_NOT_FOUND");
    if (existing.isSuperAdmin === true && !actorIsSuperAdmin) {
      throw new AppError("Only the super admin can modify the super-admin account.", 403, "SUPER_ADMIN_REQUIRED");
    }
    if (input.role === "admin" && existing.role !== "admin" && !actorIsSuperAdmin) {
      throw new AppError("Only the super admin can promote a user to administrator.", 403, "SUPER_ADMIN_REQUIRED");
    }
    if (userId === actorId && (input.status === "blocked" || input.role === "user")) {
      throw new AppError("You cannot block or demote your own account", 409, "SELF_ACCOUNT_CHANGE");
    }

    const update: Partial<{ name: string; email: string; mobile?: string | null; dateOfBirth?: Date; username?: string | null; passwordHash: string; emailVerified: boolean; emailVerifiedAt: Date | null; role: UserRole; profilePic: import("../../shared/types/common.types.js").Asset | null; status: UserStatus }> = {};
    if (!existing.dateOfBirth && input.dateOfBirth === undefined) {
      throw new AppError("Please add the user date of birth before saving this account.", 422, "DATE_OF_BIRTH_REQUIRED", { dateOfBirth: "Date of birth is required" });
    }
    if (input.name !== undefined) update.name = input.name.trim();
    if (input.email !== undefined) {
      const email = normalizeEmail(input.email)!;
      if (email !== existing.email) {
        await this.assertUnique(email, null, null, userId);
        update.emailVerified = false;
        update.emailVerifiedAt = null;
      }
      update.email = email;
    }
    if (input.mobile !== undefined) {
      const mobile = input.mobile?.trim().replace(/^\+?91(?=\d{10}$)/, "") || null;
      if (mobile && mobile !== existing.mobile) await this.assertUnique("", mobile, null, userId);
      update.mobile = mobile;
    }
    if (input.username !== undefined) {
      const username = input.username?.trim().toLowerCase() || null;
      if (username && username !== existing.username) await this.assertUnique("", null, username, userId);
      update.username = username;
    }
    if (input.password) update.passwordHash = await bcrypt.hash(input.password, 12);
    if (input.dateOfBirth !== undefined) update.dateOfBirth = input.dateOfBirth;
    if (input.role !== undefined) update.role = input.role;
    if (input.status !== undefined) update.status = input.status;
    if (input.profilePic !== undefined) update.profilePic = input.profilePic;

    const removesAdmin = existing.role === "admin" && existing.status === "active"
      && (update.role === "user" || update.status === "blocked");
    if (removesAdmin && await this._userRepository.countActiveAdmins() <= 1) {
      throw new AppError("At least one active administrator must remain", 409, "LAST_ADMIN");
    }

    try {
      const updated = await this._userRepository.updateUser(userId, update);
      if (!updated) throw new AppError("User not found", 404, "USER_NOT_FOUND");
      return this.mapUser(updated);
    } catch (error) {
      this.rethrowDuplicate(error);
    }
  }

  async updateUserStatus(userId: string, status: UserStatus, actorId: string, actorIsSuperAdmin = false): Promise<UserResponseDTO> {
    return this.updateUser(userId, { status }, actorId, actorIsSuperAdmin);
  }

  async deleteUser(userId: string, actorId: string, actorIsSuperAdmin = false): Promise<void> {
    this.ensureId(userId);
    if (userId === actorId) throw new AppError("You cannot delete your own account", 409, "SELF_ACCOUNT_DELETE");
    const existing = await this._userRepository.findUserById(userId);
    if (!existing) throw new AppError("User not found", 404, "USER_NOT_FOUND");
    if (existing.role === "admin" && !actorIsSuperAdmin) {
      throw new AppError("Only the super admin can delete administrator accounts.", 403, "SUPER_ADMIN_REQUIRED");
    }
    if (existing.role === "admin" && existing.status === "active" && await this._userRepository.countActiveAdmins() <= 1) {
      throw new AppError("At least one active administrator must remain", 409, "LAST_ADMIN");
    }
    if (!(await this._userRepository.deleteUserIfUnreferenced(userId))) {
      throw new AppError(
        "This user cannot be deleted because their account is linked to predictions, organizing committee membership, season assignments, or match audit history. Remove or reassign those references first.",
        409,
        "USER_HAS_REFERENCES",
      );
    }
  }

  private async assertUnique(email: string, mobile: string | null, username: string | null, excludeId?: string): Promise<void> {
    const [byEmail, byMobile, byUsername] = await Promise.all([
      email ? this._userRepository.findUserByEmail(email) : Promise.resolve(null),
      mobile ? this._userRepository.findUserByMobile(mobile) : Promise.resolve(null),
      username ? this._userRepository.findUserByUsername(username) : Promise.resolve(null),
    ]);
    if (byEmail && String(byEmail._id) !== excludeId) throw new AppError("Email already exists", 409, "DUPLICATE_EMAIL", { email: "Email already exists" });
    if (byMobile && String(byMobile._id) !== excludeId) throw new AppError("Mobile already exists", 409, "DUPLICATE_MOBILE", { mobile: "Mobile already exists" });
    if (byUsername && String(byUsername._id) !== excludeId) throw new AppError("Username already exists", 409, "DUPLICATE_USERNAME", { username: "Username already exists" });
  }

  private mapUser(user: SafeUserEntity): UserResponseDTO {
    return {
      _id: String(user._id), name: user.name, email: user.email, mobile: user.mobile ?? null,
      username: user.username ?? null, dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null, role: user.role, isSuperAdmin: user.isSuperAdmin === true, profilePic: user.profilePic ?? null,
      emailVerified: user.emailVerified === true && user.emailVerifiedAt instanceof Date,
      status: user.status, lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(), updatedAt: user.updatedAt.toISOString(),
    };
  }

  private mapAuthUser(user: SafeUserEntity): AuthenticatedUserDTO {
    return {
      _id: String(user._id), name: user.name, email: user.email, mobile: user.mobile ?? null,
      username: user.username ?? null, dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) ?? null, role: user.role, isSuperAdmin: user.isSuperAdmin === true, status: user.status, profilePic: user.profilePic ?? null,
      emailVerified: user.emailVerified === true && user.emailVerifiedAt instanceof Date,
    };
  }

  private ensureId(id: string): void {
    if (!Types.ObjectId.isValid(id)) throw new AppError("Invalid user ID", 400, "INVALID_ID");
  }

  private rethrowDuplicate(error: unknown): never {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: number }).code === 11000) {
      throw new AppError("A user with this email, mobile or username already exists", 409, "DUPLICATE_USER");
    }
    throw error;
  }
}
