import apiClient, { uploadFile } from './client';
import type { ApiResponse, ExtractionJob, DocumentType } from '../../types';

export const extractionApi = {
  /**
   * Upload document for extraction
   */
  upload: async (
    file: File,
    documentType?: DocumentType,
    onProgress?: (progress: number) => void
  ): Promise<ExtractionJob> => {
    const additionalData = documentType ? { documentType } : {};
    const response = await uploadFile('/extraction/upload', file, additionalData, onProgress);
    return response.data;
  },

  /**
   * Get extraction job status
   */
  getJob: async (jobId: string): Promise<ExtractionJob> => {
    const response = await apiClient.get<ApiResponse<ExtractionJob>>(
      `/extraction/${jobId}`
    );
    return response.data.data!;
  },

  /**
   * Save reviewed or manually entered data
   */
  confirm: async (
    jobId: string,
    data: Record<string, unknown>
  ): Promise<{ createdRecords: number; calendarSyncTriggered: boolean }> => {
    const response = await apiClient.post<
      ApiResponse<{ createdRecords: number; calendarSyncTriggered: boolean }>
    >(`/extraction/${jobId}/confirm`, data);
    return response.data.data!;
  },

  /**
   * Reject extraction
   */
  reject: async (jobId: string): Promise<void> => {
    await apiClient.post(`/extraction/${jobId}/reject`);
  },
};
