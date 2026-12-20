import { api, run } from "@/services/api";
import type { ApiResponse, Pagination } from "@/types/api.types";
import type {
  AdminSeasonPredictions,
  BulkPredictionResponse,
  PredictionFixture,
  PredictionMatchResults,
  PredictionResponse,
  PredictionStanding,
  PredictionSubmission,
} from "@/types/prediction.types";

export function getAdminSeasonPredictions(seasonId: string) {
  return run(() => api.get<ApiResponse<AdminSeasonPredictions>>(
    `/predictions/admin/seasons/${seasonId}`,
  ).then((response) => response.data));
}

export function getPredictionFixtures(seasonId: string, page = 1, limit = 100) {
  return run(() => api.get<ApiResponse<PredictionFixture[]>>(
    `/predictions/seasons/${seasonId}/fixtures`,
    { params: { page, limit } },
  ).then((response) => ({
    data: response.data.data,
    pagination: response.data.pagination as Pagination,
  })));
}

export function getPredictionStandings(seasonId: string, page = 1, limit = 10) {
  return run(() => api.get<ApiResponse<PredictionStanding[]>>(
    `/predictions/seasons/${seasonId}/standings`,
    { params: { page, limit } },
  ).then((response) => ({
    data: response.data.data,
    pagination: response.data.pagination as Pagination,
  })));
}

export function getMyPredictions(seasonId: string, page = 1, limit = 100) {
  return run(() => api.get<ApiResponse<PredictionResponse[]>>(
    "/predictions/me",
    { params: { seasonId, page, limit } },
  ).then((response) => ({
    data: response.data.data,
    pagination: response.data.pagination as Pagination,
  })));
}

export function submitPrediction(input: PredictionSubmission) {
  return run(() => api.post<ApiResponse<PredictionResponse>>(
    "/predictions",
    input,
  ).then((response) => response.data));
}

export function submitPredictionsBulk(predictions: PredictionSubmission[]) {
  return run(() => api.post<ApiResponse<BulkPredictionResponse>>(
    "/predictions/bulk",
    { predictions },
  ).then((response) => response.data));
}

export function updatePrediction(
  predictionId: string,
  input: Pick<PredictionSubmission, "predictedHomeScore" | "predictedAwayScore">,
) {
  return run(() => api.patch<ApiResponse<PredictionResponse>>(
    `/predictions/${predictionId}`,
    input,
  ).then((response) => response.data));
}

export function getMatchPredictionResults(matchId: string, page = 1, limit = 10) {
  return run(() => api.get<ApiResponse<PredictionMatchResults>>(
    `/predictions/matches/${matchId}/results`,
    { params: { page, limit } },
  ).then((response) => response.data));
}

export async function getAllPredictionFixtures(seasonId: string) {
  const firstPage = await getPredictionFixtures(seasonId, 1, 100);
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pagination.totalPages - 1) }, (_, index) =>
      getPredictionFixtures(seasonId, index + 2, 100),
    ),
  );
  return [...firstPage.data, ...remaining.flatMap((page) => page.data)];
}

export async function getAllMyPredictions(seasonId: string) {
  const firstPage = await getMyPredictions(seasonId, 1, 100);
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pagination.totalPages - 1) }, (_, index) =>
      getMyPredictions(seasonId, index + 2, 100),
    ),
  );
  return [...firstPage.data, ...remaining.flatMap((page) => page.data)];
}
