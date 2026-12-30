import apiClient from './client';
import { browserTimezone } from '../../utils/time';
import type { ApiResponse, CalendarStatus, CalendarSyncResult } from '../../types';

export const calendarApi = {
  getStatus: async (): Promise<CalendarStatus> => {
    const response = await apiClient.get<ApiResponse<CalendarStatus>>('/calendar/status');
    return response.data.data!;
  },

  /** The Google consent page to send the student to. */
  getConnectUrl: async (): Promise<string> => {
    const response = await apiClient.get<ApiResponse<{ url: string }>>('/calendar/connect', {
      params: { timezone: browserTimezone() },
    });
    return response.data.data!.url;
  },

  finishConnect: async (code: string, state: string): Promise<CalendarStatus> => {
    const response = await apiClient.post<ApiResponse<CalendarStatus>>('/calendar/callback', { code, state });
    return response.data.data!;
  },

  resync: async (): Promise<CalendarSyncResult> => {
    const response = await apiClient.post<ApiResponse<CalendarSyncResult>>('/calendar/resync');
    return response.data.data!;
  },

  /** revoked is false when Google could not be told; the student can then remove access there. */
  disconnect: async (): Promise<{ revoked: boolean }> => {
    const response = await apiClient.delete<ApiResponse<{ revoked: boolean }>>('/calendar/disconnect');
    return response.data.data!;
  },
};
