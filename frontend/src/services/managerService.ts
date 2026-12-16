import { USE_MOCK_API } from "@/config/env";
import { previewRepository } from "@/mocks/repository";
import { api, run } from "@/services/api";
import type { ApiResponse } from "@/types/api.types";
import type {
  AdminManager,
  ManagerQuery,
  ManagerResponse,
  ManagerWrite,
  ManagerPatch,
  ManagerRoleGroup,
} from "@/types/manager.types";

export function getManagers(params: ManagerQuery = {}): Promise<ApiResponse<ManagerResponse[]>> {
  return run<ApiResponse<ManagerResponse[]>>(() =>
    USE_MOCK_API
      ? previewRepository.getManagers(params)
      : api.get<ApiResponse<ManagerResponse[]>>("/managers", { params }).then((response) => response.data),
  );
}

export async function getAllManagers(): Promise<ApiResponse<ManagerResponse[]>> {
  const firstPage = await getManagers({ page: 1, limit: 100 });
  const totalPages = firstPage.pagination?.totalPages ?? 1;
  if (totalPages <= 1) return firstPage;
  const remaining = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      getManagers({ page: index + 2, limit: 100 }),
    ),
  );
  return {
    ...firstPage,
    data: [...firstPage.data, ...remaining.flatMap((page) => page.data)],
  };
}

export function getManagementRoles(): Promise<ApiResponse<ManagerRoleGroup[]>> {
  return run<ApiResponse<ManagerRoleGroup[]>>(() =>
    USE_MOCK_API
      ? previewRepository.getManagementRoles()
      : api.get<ApiResponse<ManagerRoleGroup[]>>("/managers/roles").then((response) => response.data),
  );
}

export function getManagerById(id: string): Promise<ApiResponse<ManagerResponse>> {
  return run<ApiResponse<ManagerResponse>>(() =>
    USE_MOCK_API
      ? previewRepository.getManager(id)
      : api.get<ApiResponse<ManagerResponse>>(`/managers/${id}`).then((response) => response.data),
  );
}

export function createManager(data: ManagerWrite): Promise<ApiResponse<AdminManager>> {
  return run<ApiResponse<AdminManager>>(() =>
    USE_MOCK_API
      ? previewRepository.createManager(data)
      : api.post<ApiResponse<AdminManager>>("/managers", data).then((response) => response.data),
  );
}

export function updateManager(id: string, data: ManagerPatch): Promise<ApiResponse<AdminManager>> {
  return run<ApiResponse<AdminManager>>(() =>
    USE_MOCK_API
      ? previewRepository.updateManager(id, data)
      : api.patch<ApiResponse<AdminManager>>(`/managers/${id}`, data).then((response) => response.data),
  );
}

export function deleteManager(id: string): Promise<ApiResponse<null>> {
  return run<ApiResponse<null>>(() =>
    USE_MOCK_API
      ? previewRepository.deleteManager(id)
      : api.delete<ApiResponse<null>>(`/managers/${id}`).then((response) => response.data),
  );
}