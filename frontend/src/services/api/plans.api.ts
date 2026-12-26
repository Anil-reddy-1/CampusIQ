import apiClient from './client';
import { browserTimezone } from '../../utils/time';
import type { ApiResponse, StudyPlan, StudyPlanOptions, StudySession } from '../../types';

export const plansApi = {
  /** Replaces the current plan. */
  generate: async (options: StudyPlanOptions): Promise<StudyPlan> => {
    const response = await apiClient.post<ApiResponse<StudyPlan>>('/plans/generate', {
      ...options,
      timezone: browserTimezone(),
    });
    return response.data.data!;
  },

  getCurrent: async (): Promise<StudyPlan | null> => {
    const response = await apiClient.get<ApiResponse<StudyPlan | null>>('/plans/current');
    return response.data.data ?? null;
  },

  setCompleted: async (sessionId: string, completed: boolean): Promise<StudySession> => {
    const response = await apiClient.patch<ApiResponse<StudySession>>(`/plans/sessions/${sessionId}`, { completed });
    return response.data.data!;
  },

  delete: async (): Promise<void> => {
    await apiClient.delete('/plans/current');
  },
};
