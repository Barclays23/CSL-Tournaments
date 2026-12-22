import { UserModel, type UserRecord } from "./user.model.js";
import { OrganizingCommitteeModel } from "../organizingCommittee/organizingCommittee.model.js";
import { PredictionModel } from "../predictions/prediction.model.js";
import { SeasonModel } from "../seasons/season.model.js";
import { SeasonMatchModel } from "../matches/seasonMatch.model.js";
import { Types, type QueryFilter, type UpdateQuery } from "mongoose";
import type { IUserRepository } from "./user.interfaces.js";
import type { SafeUserEntity, UserEntity } from "./user.types.js";
import type { AdminUserCreateDTO, CreateUserDto, UserListFilter } from "./user.dto.js";
import type { Asset } from "../../shared/types/common.types.js";

const safeProjection = "name email username mobile dateOfBirth role isSuperAdmin profilePic status lastLoginAt emailVerified emailVerifiedAt createdAt updatedAt";

export class UserRepository implements IUserRepository {
  async findUserByEmail(email: string): Promise<UserEntity | null> {
    return UserModel.findOne({ email }).select("+passwordHash").lean<UserEntity>().exec();
  }

  async findUserById(userId: string): Promise<SafeUserEntity | null> {
    return UserModel.findById(userId).select(safeProjection).lean<SafeUserEntity>().exec();
  }

  async findUserByMobile(mobile: string): Promise<UserEntity | null> {
    return UserModel.findOne({ mobile }).select("+passwordHash").lean<UserEntity>().exec();
  }

  async findUserByUsername(username: string): Promise<UserEntity | null> {
    return UserModel.findOne({ username }).select("+passwordHash").lean<UserEntity>().exec();
  }

  async findUsers(filter: UserListFilter, page: number, limit: number, options: { excludeCommitteeMembers?: boolean } = {}): Promise<{ items: SafeUserEntity[]; total: number }> {
    const mongoFilter = filter as QueryFilter<UserRecord>;
    if (options.excludeCommitteeMembers) {
      const assignedUserRefs = await OrganizingCommitteeModel.distinct("userRef").exec();
      mongoFilter._id = { $nin: assignedUserRefs };
    }
    const [items, total] = await Promise.all([
      UserModel.find(mongoFilter).select(safeProjection).sort({ name: 1, _id: 1 })
        .skip((page - 1) * limit).limit(limit).lean<SafeUserEntity[]>().exec(),
      UserModel.countDocuments(mongoFilter).exec(),
    ]);
    return { items, total };
  }

  countActiveAdmins(): Promise<number> {
    return UserModel.countDocuments({ role: "admin", status: "active" }).exec();
  }

  async ensureSuperAdminByEmail(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    await UserModel.updateMany({ email: { $ne: normalizedEmail } }, { $set: { isSuperAdmin: false } }, { runValidators: true }).exec();
    await UserModel.updateOne({ email: normalizedEmail, role: "admin" }, { $set: { isSuperAdmin: true } }, { runValidators: true }).exec();
    await UserModel.updateOne({ email: normalizedEmail, role: { $ne: "admin" } }, { $set: { isSuperAdmin: false } }, { runValidators: true }).exec();
  }

  async markEmailVerified(email: string, verifiedAt: Date): Promise<UserEntity | null> {
    return UserModel.findOneAndUpdate(
      { email, $or: [{ emailVerified: { $ne: true } }, { emailVerifiedAt: null }, { emailVerifiedAt: { $exists: false } }] },
      { $set: { emailVerified: true, emailVerifiedAt: verifiedAt } },
      { returnDocument: "after", runValidators: true },
    ).select("+passwordHash").lean<UserEntity>().exec();
  }

  async updateLastLoginAt(userId: string, at: Date): Promise<void> {
    await UserModel.updateOne({ _id: userId, status: "active" }, { $set: { lastLoginAt: at } }).exec();
  }

  async markBootstrapAdminEmailVerified(email: string, verifiedAt: Date): Promise<void> {
    await UserModel.updateOne(
      {
        email,
        role: "admin",
        $or: [
          { emailVerified: { $ne: true } },
          { emailVerifiedAt: null },
          { emailVerifiedAt: { $exists: false } },
        ],
      },
      { $set: { emailVerified: true, emailVerifiedAt: verifiedAt } },
      { runValidators: true },
    ).exec();
  }

  async createAdminUser(data: AdminUserCreateDTO): Promise<SafeUserEntity> {
    const verifiedAt = new Date();
    const createdUser = await UserModel.create({
      name: data.name,
      email: data.email,
      ...(data.mobile ? { mobile: data.mobile } : {}),
      ...(data.username ? { username: data.username } : {}),
      passwordHash: data.passwordHash,
      role: "admin",
      profilePic: null,
      emailVerified: true,
      emailVerifiedAt: verifiedAt,
      status: "active",
      lastLoginAt: null,
    });
    const savedUser = await this.findUserById(String(createdUser._id));
    if (!savedUser) throw new Error("Created administrator could not be retrieved");
    return savedUser;
  }

  async createRegisteredUser(data: import("./user.dto.js").RegisteredUserCreateDTO): Promise<SafeUserEntity> {
    const createdUser = await UserModel.create({
      name: data.name,
      email: data.email,
      mobile: data.mobile,
      dateOfBirth: data.dateOfBirth,
      passwordHash: data.passwordHash,
      role: "user",
      profilePic: data.profilePic,
      emailVerified: false,
      emailVerifiedAt: null,
      status: "active",
      lastLoginAt: null,
    });
    const savedUser = await this.findUserById(String(createdUser._id));
    if (!savedUser) throw new Error("Created user could not be retrieved");
    return savedUser;
  }

  async createUser(data: Omit<CreateUserDto, "password"> & { passwordHash: string; profilePic: Asset | null; initialPasswordSetupTokenHash: string; initialPasswordSetupExpiresAt: Date }): Promise<SafeUserEntity> {
    const createdUser = await UserModel.create({
      name: data.name,
      email: data.email,
      ...(data.mobile ? { mobile: data.mobile } : {}),
      dateOfBirth: data.dateOfBirth,
      ...(data.username ? { username: data.username } : {}),
      passwordHash: data.passwordHash,
      role: data.role ?? "user",
      profilePic: data.profilePic,
      emailVerified: false,
      emailVerifiedAt: null,
      initialPasswordSetupTokenHash: data.initialPasswordSetupTokenHash,
      initialPasswordSetupExpiresAt: data.initialPasswordSetupExpiresAt,
      status: data.status ?? "active",
      lastLoginAt: null,
    });
    const savedUser = await this.findUserById(String(createdUser._id));
    if (!savedUser) throw new Error("Created user could not be retrieved");
    return savedUser;
  }

  async updateUser(
    userId: string,
    data: Partial<{ name: string; email: string; mobile?: string | null; dateOfBirth?: Date; username?: string | null; passwordHash: string; emailVerified?: boolean; emailVerifiedAt?: Date | null; role: "user" | "admin"; profilePic: Asset | null; status: "active" | "blocked" }>,
  ): Promise<SafeUserEntity | null> {
    const set: Record<string, unknown> = { ...data };
    const unset: Record<string, 1> = {};
    if (data.mobile === null) { delete set.mobile; unset.mobile = 1; }
    if (data.username === null) { delete set.username; unset.username = 1; }
    const update: UpdateQuery<UserRecord> = {};
    if (Object.keys(set).length) update.$set = set as UpdateQuery<UserRecord>["$set"];
    if (Object.keys(unset).length) update.$unset = unset as UpdateQuery<UserRecord>["$unset"];
    return UserModel.findByIdAndUpdate(userId, update, { returnDocument: "after", runValidators: true })
      .select(safeProjection).lean<SafeUserEntity>().exec();
  }

  async completeInitialPasswordSetup(tokenHash: string, passwordHash: string, now: Date): Promise<boolean> {
    const updated = await UserModel.findOneAndUpdate(
      { initialPasswordSetupTokenHash: tokenHash, initialPasswordSetupExpiresAt: { $gt: now } },
      { $set: { passwordHash, emailVerified: true, emailVerifiedAt: now }, $unset: { initialPasswordSetupTokenHash: 1, initialPasswordSetupExpiresAt: 1 } },
      { returnDocument: "after", runValidators: true },
    ).select("_id").lean().exec();
    return Boolean(updated);
  }

  async hasUserReferences(userId: string): Promise<boolean> {
    const userRef = new Types.ObjectId(userId);
    const matchActorPaths = [
      "statusHistory.changedBy",
      "correctionHistory.correctedBy",
      "resolution.decidedBy",
      "tossDecision.decidedBy",
      "officialResultReopenHistory.previousDecision.decidedBy",
      "officialResultReopenHistory.reopenedBy",
      "voidReopenHistory.previousDecision.decidedBy",
      "voidReopenHistory.reopenedBy",
      "tossDecisionReopenHistory.previousDecision.decidedBy",
      "tossDecisionReopenHistory.withdrawnBy",
      "auditHistory.actor",
      "eventAuditHistory.actor",
    ];
    const matchAuditFilter = { $or: matchActorPaths.map((path) => ({ [path]: userRef })) };
    const checks = await Promise.all([
      PredictionModel.exists({ userRef }),
      OrganizingCommitteeModel.exists({ userRef }),
      SeasonModel.exists({ $or: [
        { "organizingCommittee.userRef": userRef },
        { "organizerAuditHistory.actorRef": userRef },
      ] }),
      SeasonMatchModel.exists(matchAuditFilter),
    ]);
    return checks.some(Boolean);
  }

  async deleteUserIfUnreferenced(userId: string): Promise<boolean> {
    const session = await import("mongoose").then(({ default: mongoose }) => mongoose.startSession());
    let deleted = false;
    try {
      await session.withTransaction(async () => {
        const userRef = new Types.ObjectId(userId);
        const matchActorPaths = [
          "statusHistory.changedBy",
          "correctionHistory.correctedBy",
          "resolution.decidedBy",
          "tossDecision.decidedBy",
          "officialResultReopenHistory.previousDecision.decidedBy",
          "officialResultReopenHistory.reopenedBy",
          "voidReopenHistory.previousDecision.decidedBy",
          "voidReopenHistory.reopenedBy",
          "tossDecisionReopenHistory.previousDecision.decidedBy",
          "tossDecisionReopenHistory.withdrawnBy",
          "auditHistory.actor",
          "eventAuditHistory.actor",
        ];

        // Run transaction queries sequentially: the MongoDB driver does not
        // support parallel operations inside a transaction.
        const predictions = await PredictionModel.countDocuments({ userRef }).session(session).exec();
        const committeeAssignments = await OrganizingCommitteeModel.countDocuments({ userRef }).session(session).exec();
        const seasonAssignmentsAndAudit = await SeasonModel.countDocuments({
          $or: [
            { "organizingCommittee.userRef": userRef },
            { "organizerAuditHistory.actorRef": userRef },
          ],
        }).session(session).exec();
        const matchAuditHistory = await SeasonMatchModel.countDocuments({
          $or: matchActorPaths.map((path) => ({ [path]: userRef })),
        }).session(session).exec();

        if (predictions + committeeAssignments + seasonAssignmentsAndAudit + matchAuditHistory > 0) return;

        const result = await UserModel.deleteOne({ _id: userRef }).session(session).exec();
        deleted = result.deletedCount === 1;
      });
    } finally {
      await session.endSession();
    }
    return deleted;
  }

  async deleteUser(userId: string): Promise<boolean> {
    const deleted = await UserModel.findByIdAndDelete(userId).select("_id").lean().exec();
    return deleted !== null;
  }}
