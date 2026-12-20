import { USE_MOCK_API } from "@/config/env";
import { organizingPreviewRepository } from "@/mocks/organizingRepository";
import { api, run } from "@/services/api";
import type { ApiResponse } from "@/types/api.types";
import type {
  AdminOrganizingClub,
  AdminOrganizingCommittee,
  OrganizingClubWrite,
  OrganizingCommitteeWrite,
  OrganizingQuery,
} from "@/types/organizing.types";

export function getOrganizingClubs(params: OrganizingQuery = {}) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.getOrganizingClubs(params)
    : api.get<ApiResponse<AdminOrganizingClub[]>>("/organizing-clubs", { params }).then((response) => response.data));
}

export function createOrganizingClub(data: OrganizingClubWrite) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.createOrganizingClub(data)
    : api.post<ApiResponse<AdminOrganizingClub>>("/organizing-clubs", data).then((response) => response.data));
}

export function updateOrganizingClub(id: string, data: Partial<OrganizingClubWrite>) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.updateOrganizingClub(id, data)
    : api.patch<ApiResponse<AdminOrganizingClub>>(`/organizing-clubs/${id}`, data).then((response) => response.data));
}

export function deleteOrganizingClub(id: string) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.deleteOrganizingClub(id)
    : api.delete<ApiResponse<null>>(`/organizing-clubs/${id}`).then((response) => response.data));
}

export function getOrganizingCommittee(params: OrganizingQuery = {}) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.getOrganizingCommittee(params)
    : api.get<ApiResponse<AdminOrganizingCommittee[]>>("/organizing-committee", { params }).then((response) => response.data));
}

export function createOrganizingCommittee(data: OrganizingCommitteeWrite) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.createOrganizingCommittee(data)
    : api.post<ApiResponse<AdminOrganizingCommittee>>("/organizing-committee", data).then((response) => response.data));
}

export function updateOrganizingCommittee(id: string, data: Partial<OrganizingCommitteeWrite>) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.updateOrganizingCommittee(id, data)
    : api.patch<ApiResponse<AdminOrganizingCommittee>>(`/organizing-committee/${id}`, data).then((response) => response.data));
}

export function deleteOrganizingCommittee(id: string) {
  return run(() => USE_MOCK_API
    ? organizingPreviewRepository.deleteOrganizingCommittee(id)
    : api.delete<ApiResponse<null>>(`/organizing-committee/${id}`).then((response) => response.data));
}
