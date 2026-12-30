import apiClient from './client';
import { browserTimezone } from '../../utils/time';
import type { ApiResponse, DashboardAnalytics } from '../../types';

export const analyticsApi = {
  /**
   * Get dashboard analytics
   */
  getDashboard: async (): Promise<DashboardAnalytics> => {
    const response = await apiClient.get<ApiResponse<DashboardAnalytics>>('/analytics/dashboard', {
      params: { timezone: browserTimezone() },
    });
    return response.data.data!;
  },
};
