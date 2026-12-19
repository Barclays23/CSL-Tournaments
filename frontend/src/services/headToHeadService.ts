import { USE_MOCK_API } from "@/config/env";
import { seasonPreviewRepository } from "@/mocks/seasonRepository";
import { api, run } from "@/services/api";
import type { ApiResponse } from "@/types/api.types";
import type { HeadToHeadResponse } from "@/types/headToHead.types";

export function getHeadToHead(teamAId: string, teamBId: string, page = 1, limit = 10) {
  return run(() => USE_MOCK_API
    ? seasonPreviewRepository.getHeadToHead(teamAId, teamBId, page, limit)
    : api.get<ApiResponse<HeadToHeadResponse>>("/head-to-head", {
        params: { teamAId, teamBId, page, limit },
      }).then((response) => response.data));
}