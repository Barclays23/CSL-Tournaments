import { useEffect, useState } from "react";
import { useServiceQuery } from "@/hooks/useServiceQuery";
import { getTeams } from "@/services/teamService";
import { getManagementRoles } from "@/services/managerService";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { managerFormSchema, type ManagerFormValues } from "@/schemas/manager.schema";
import type { Asset } from "@/types/api.types";
import type { AdminManager, PublicManager } from "@/types/manager.types";
import { applyFieldErrors, isAdminRecord } from "@/utils/forms";

function getManagerFormDefaults(manager?: PublicManager | AdminManager | null): ManagerFormValues {
  const admin = manager && isAdminRecord(manager) ? manager : null;
  return {
    name: manager?.name ?? "",
    mobile: admin?.mobile ?? "",
    email: admin?.email ?? "",
    dateOfBirth: admin?.dateOfBirth ? admin.dateOfBirth.slice(0, 10) : "",
    role: manager?.role ?? "",
    defaultTeamRef: manager?.defaultTeamRef ?? manager?.defaultTeam?._id ?? "",
    status: manager?.status ?? "active",
  };
}

export function ManagerForm({
  manager,
  submitting,
  onSubmit,
}: {
  manager?: PublicManager | AdminManager | null;
  submitting: boolean;
  onSubmit: (values: ManagerFormValues, photo: Asset | null) => Promise<void>;
}) {
  const [photo, setPhoto] = useState<Asset | null>(manager?.profilePic ?? null);
  const roleGroupsQuery = useServiceQuery(() => getManagementRoles(), []);
  const teamsQuery = useServiceQuery(() => getTeams(), []);
  const roleGroups = roleGroupsQuery.data?.data ?? [];

  const form = useForm<ManagerFormValues>({
    resolver: zodResolver(managerFormSchema) as Resolver<ManagerFormValues>,
    mode: "onTouched",
    defaultValues: getManagerFormDefaults(manager),
  });

  const { register, handleSubmit, setError, reset, setValue, formState } = form;

  useEffect(() => {
    reset(getManagerFormDefaults(manager));
    setPhoto(manager?.profilePic ?? null);
  }, [manager, reset]);

  useEffect(() => {
    setValue("defaultTeamRef", getManagerFormDefaults(manager).defaultTeamRef, { shouldDirty: false });
  }, [manager, teamsQuery.data, setValue]);

  return (
    <form
      className="grid gap-4"
      onSubmit={handleSubmit(async (values) => {
        if (!manager && !values.role) {
          setError("role", { type: "manual", message: "Select a management position" });
          return;
        }
        try {
          const currentRoleIsSupported = !manager?.role || roleGroups.some((group) => group.roles.includes(manager.role ?? ""));
          const roleToSubmit = manager?.role && !currentRoleIsSupported && !values.role
            ? manager.role
            : values.role;
          await onSubmit({ ...values, role: roleToSubmit }, photo);
        } catch (error) {
          applyFieldErrors(error, setError);
          throw error;
        }
      })}
    >
      <ImageUploader
        label="Profile picture"
        purpose="manager-profile"
        value={photo}
        onChange={setPhoto}
      />

      <FormField label="Name" required error={formState.errors.name?.message}>
        <Input placeholder="Enter full name" {...register("name")} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Mobile" required error={formState.errors.mobile?.message}>
          <Input {...register("mobile")} inputMode="tel" placeholder="9847012345" />
        </FormField>
        <FormField label="Email" error={formState.errors.email?.message}>
          <Input type="email" placeholder="manager@example.com" {...register("email")} />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Date of birth" error={formState.errors.dateOfBirth?.message}>
          <Input type="date" {...register("dateOfBirth")} />
        </FormField>
        <FormField label="Management position" required error={formState.errors.role?.message}>
          <Select {...register("role")}>
            <option value="">Select a management position</option>
            {roleGroups.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.roles.map((role) => <option key={role} value={role}>{role}</option>)}
              </optgroup>
            ))}
          </Select>
          {manager?.role && !roleGroups.some((group) => group.roles.includes(manager.role ?? "")) ? (
            <p className="mt-1 text-xs text-muted">Current saved position: {manager.role}. Choose a supported position to replace it, or leave it unchanged.</p>
          ) : null}
          {roleGroupsQuery.error ? <p className="mt-1 text-xs text-danger">Could not load management positions: {roleGroupsQuery.error}</p> : null}
        </FormField>
      </div>

      <FormField label="Default team">
        <Select {...register("defaultTeamRef")}>
          <option value="">No default team</option>
          {(teamsQuery.data?.data ?? []).filter((team) => team.status === "active").map((team) => (
            <option key={team._id} value={team._id}>{team.name}</option>
          ))}
        </Select>
        <p className="mt-1 text-xs text-muted">Used for automatic assignment when this permanent team is registered in a future season. Changing it does not alter existing season assignments.</p>
        {teamsQuery.error ? <p className="mt-1 text-xs text-danger">Could not load permanent teams: {teamsQuery.error}</p> : null}
      </FormField>

      <FormField label="Status" error={formState.errors.status?.message}>
        <Select {...register("status")}>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </Select>
      </FormField>

      <p className="text-xs text-muted">
        Season-wise assignments are managed separately in each season's Management Personnel section.
      </p>

      <Button type="submit" disabled={submitting || roleGroupsQuery.loading || teamsQuery.loading || Boolean(roleGroupsQuery.error) || Boolean(teamsQuery.error)}>
        {submitting ? "Saving…" : "Save personnel profile"}
      </Button>
    </form>
  );
}
