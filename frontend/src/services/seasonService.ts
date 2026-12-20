import { USE_MOCK_API } from "@/config/env";
import { seasonPreviewRepository } from "@/mocks/seasonRepository";
import { api, run } from "@/services/api";
import type { ApiResponse } from "@/types/api.types";
import type { AuctionLot, AuctionLotsQuery, AuctionLotStatus, AuctionSummary, NominatePlayerInput, Season, SeasonTeam, SeasonWrite, SeasonPatch, UpdateAuctionLotInput, SeasonTeamJerseyNumberChange, SeasonStatus, SeasonOrganizerManagement, SeasonOrganizersUpdateInput } from "@/types/season.types";

export function getSeasons() {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.getSeasons() : api.get<ApiResponse<Season[]>>("/seasons").then((r) => r.data));
}

export function getSeasonById(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.getSeasons().then((response) => {
        const season = response.data.find((item) => item._id === id);
        if (!season) throw new Error("Season not found");
        return { ...response, data: season };
      })
    : api.get<ApiResponse<Season>>("/seasons/" + id).then((response) => response.data));
}
export function getSeasonOrganizerManagement(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.getSeasonOrganizerManagement(id)
    : api.get<ApiResponse<SeasonOrganizerManagement>>("/seasons/" + id + "/organizers/manage").then((response) => response.data));
}
export function updateSeasonOrganizers(id: string, data: SeasonOrganizersUpdateInput) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.updateSeasonOrganizers(id, data)
    : api.patch<ApiResponse<SeasonOrganizerManagement>>("/seasons/" + id + "/organizers/manage", data).then((response) => response.data));
}
export function createSeason(data: SeasonWrite) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.createSeason(data) : api.post<ApiResponse<Season>>("/seasons", data).then((r) => r.data));
}
export function updateSeason(id: string, data: SeasonPatch) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.updateSeason(id, data) : api.patch<ApiResponse<Season>>("/seasons/" + id, data).then((r) => r.data));
}
export function transitionSeason(id: string, status: Extract<SeasonStatus, "draft" | "upcoming" | "active">) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.transitionSeason(id, status) : api.patch<ApiResponse<Season>>("/seasons/" + id + "/lifecycle", { status }).then((r) => r.data));
}
export function finalizeSeasonGroupStage(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.finalizeGroupStage(id) : api.post<ApiResponse<Season>>("/seasons/" + id + "/group-stage/finalize").then((r) => r.data));
}
export function reopenSeasonGroupStage(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.reopenGroupStage(id) : api.post<ApiResponse<Season>>("/seasons/" + id + "/group-stage/reopen").then((r) => r.data));
}
export function startSeasonAuction(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.startSeasonAuction(id)
    : api.post<ApiResponse<Season>>("/seasons/" + id + "/auction/start").then((r) => r.data));
}
export function completeSeasonAuction(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.completeSeasonAuction(id)
    : api.post<ApiResponse<Season>>("/seasons/" + id + "/auction/complete").then((r) => r.data));
}
export function reopenSeasonAuction(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.reopenSeasonAuction(id)
    : api.post<ApiResponse<Season>>("/seasons/" + id + "/auction/reopen").then((r) => r.data));
}
export function deletePendingAuctionLot(id: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.deletePendingAuctionLot(id)
    : api.delete<ApiResponse<null>>("/auction-lots/" + id).then((r) => r.data));
}
export function removeAllAuctionLots(seasonId: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.removeAllAuctionLots(seasonId)
    : api.delete<ApiResponse<{ deletedCount: number }>>("/auction-lots/season/" + seasonId).then((r) => r.data));
}
export function resetAllAuctionLots(seasonId: string) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.resetAllAuctionLots(seasonId)
    : api.post<ApiResponse<{ resetCount: number }>>("/auction-lots/season/" + seasonId + "/reset").then((r) => r.data));
}
export function completeSeason(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.completeSeason(id) : api.post<ApiResponse<Season>>("/seasons/" + id + "/complete").then((r) => r.data));
}
export function archiveSeason(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.archiveSeason(id) : api.post<ApiResponse<Season>>("/seasons/" + id + "/archive").then((r) => r.data));
}
export function deleteSeason(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.deleteSeason(id) : api.delete<ApiResponse<null>>("/seasons/" + id).then((r) => r.data));
}
export function registerSeasonTeams(id: string, teamIds: string[]) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.registerSeasonTeams(id, teamIds) : api.post<ApiResponse<SeasonTeam[]>>("/seasons/" + id + "/teams", { teamIds }).then((r) => r.data));
}
export function getSeasonTeams(id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.getSeasonTeams(id) : api.get<ApiResponse<SeasonTeam[]>>("/seasons/" + id + "/teams").then((r) => r.data));
}
export function updateSeasonTeam(seasonId: string, id: string, data: { groupId?: string | null; managerIds?: string[] }) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.updateSeasonTeam(id, data) : api.patch<ApiResponse<SeasonTeam>>("/seasons/" + seasonId + "/teams/" + id, data).then((r) => r.data));
}
export function updateSeasonTeamJerseyNumbers(seasonId: string, seasonTeamId: string, items: SeasonTeamJerseyNumberChange[]) {
  const payload = { items };
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.updateSeasonTeamJerseyNumbers(seasonId, seasonTeamId, payload)
    : api.patch<ApiResponse<{ updatedCount: number }>>("/seasons/" + seasonId + "/teams/" + seasonTeamId + "/jersey-numbers", payload).then((r) => r.data));
}
export function transferSeasonTeamManager(seasonId: string, destinationSeasonTeamId: string, managerId: string, sourceSeasonTeamId: string) {
  const body = { managerId, sourceSeasonTeamId };
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.transferSeasonTeamManager(seasonId, destinationSeasonTeamId, body)
    : api.post<ApiResponse<SeasonTeam>>("/seasons/" + seasonId + "/teams/" + destinationSeasonTeamId + "/transfer", body).then((r) => r.data));
}
export function removeSeasonTeam(seasonId: string, id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.removeSeasonTeam(seasonId, id) : api.delete<ApiResponse<null>>("/seasons/" + seasonId + "/teams/" + id).then((r) => r.data));
}
export function recallSeasonTeam(seasonId: string, id: string, reason: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.recallSeasonTeam(seasonId, id, reason) : api.post<ApiResponse<SeasonTeam>>("/seasons/" + seasonId + "/teams/" + id + "/recall", { reason }).then((r) => r.data));
}
export function withdrawSeasonTeam(seasonId: string, id: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.withdrawSeasonTeam(seasonId, id) : api.post<ApiResponse<SeasonTeam>>("/seasons/" + seasonId + "/teams/" + id + "/withdraw").then((r) => r.data));
}
export function getAuctionSummary(seasonId: string) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.getAuctionSummary(seasonId) : api.get<ApiResponse<AuctionSummary>>("/auctions/summary", { params: { seasonId } }).then((r) => r.data));
}
export function getAuctionLots(query: AuctionLotsQuery) {
  return run(async () => {
    if (USE_MOCK_API) return seasonPreviewRepository.getAuctionLots(query);
    const response = await api.get<ApiResponse<AuctionLot[]>>("/auctions", { params: query });
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const total = response.data.pagination?.total ?? response.data.data.length;
    return {
      ...response.data,
      pagination: response.data.pagination ?? {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });
}

export async function getAllAuctionLots(seasonId: string) {
  const firstPage = await getAuctionLots({ seasonId, page: 1, limit: 100 });
  const totalPages = firstPage.pagination?.totalPages ?? 1;
  if (totalPages <= 1) return firstPage;

  const remainingPages = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      getAuctionLots({ seasonId, page: index + 2, limit: 100 }),
    ),
  );
  return {
    ...firstPage,
    data: [
      ...firstPage.data,
      ...remainingPages.flatMap((response) => response.data),
    ],
  };
}
export function nominatePlayer(data: NominatePlayerInput) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.nominatePlayer(data) : api.post<ApiResponse<AuctionLot>>("/auction-lots", data).then((r) => r.data));
}
export function sellAuctionLot(id: string, data: { seasonTeamId: string; purchasePrice: number }) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.sellAuctionLot(id, data) : api.patch<ApiResponse<AuctionLot>>("/auction-lots/" + id + "/sell", data).then((r) => r.data));
}
export function updateAuctionLot(id: string, data: UpdateAuctionLotInput) {
  return run(() => USE_MOCK_API ? seasonPreviewRepository.updateAuctionLot(id, data) : api.patch<ApiResponse<AuctionLot>>("/auction-lots/" + id, data).then((r) => r.data));
}
export function updateAuctionLotStatus(id: string, auctionStatus: AuctionLotStatus) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.updateAuctionLot(id, { auctionStatus })
    : api.patch<ApiResponse<AuctionLot>>("/auction-lots/" + id + "/status", { auctionStatus }).then((r) => r.data));
}
