import apiClient from './client';
import type { ApiResponse, ScheduleKind, ScheduleRecords } from '../../types';

/** calendarSyncTriggered: the change is also on its way to Google Calendar. */
type Changed<T = unknown> = T & { calendarSyncTriggered: boolean };

export interface Term {
  start: string;
  end: string;
}

const termPath = ({ start, end }: Term) => `/timetable/terms/${start}/${end}`;

/** Saved classes, exams and deadlines. */
export const scheduleApi = {
  list: async <K extends ScheduleKind>(kind: K): Promise<ScheduleRecords[K][]> => {
    const response = await apiClient.get<ApiResponse<ScheduleRecords[K][]>>(`/${kind}`);
    return response.data.data!;
  },

  create: async (kind: ScheduleKind, values: Record<string, unknown>): Promise<Changed> => {
    const response = await apiClient.post<ApiResponse<Changed>>(`/${kind}`, values);
    return response.data.data!;
  },

  /** Send only the fields that changed. */
  update: async (kind: ScheduleKind, id: string, changes: Record<string, unknown>): Promise<Changed> => {
    const response = await apiClient.patch<ApiResponse<Changed>>(`/${kind}/${id}`, changes);
    return response.data.data!;
  },

  delete: async (kind: ScheduleKind, id: string): Promise<Changed> => {
    const response = await apiClient.delete<ApiResponse<Changed>>(`/${kind}/${id}`);
    return response.data.data!;
  },

  /** Change the dates of every class in a term. */
  updateTerm: async (term: Term, dates: Term): Promise<Changed<{ count: number }>> => {
    const response = await apiClient.patch<ApiResponse<Changed<{ count: number }>>>(termPath(term), {
      semesterStartDate: dates.start,
      semesterEndDate: dates.end,
    });
    return response.data.data!;
  },

  deleteTerm: async (term: Term): Promise<Changed<{ count: number }>> => {
    const response = await apiClient.delete<ApiResponse<Changed<{ count: number }>>>(termPath(term));
    return response.data.data!;
  },
};
