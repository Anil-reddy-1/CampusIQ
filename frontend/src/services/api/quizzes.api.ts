import apiClient, { GENERATION_TIMEOUT_MS } from './client';
import type { ApiResponse, Quiz, QuizAnswer, QuizDifficulty, QuizSummary, StudySource } from '../../types';

export const quizzesApi = {
  generate: async (data: StudySource & { difficulty: QuizDifficulty; questionCount: number }): Promise<Quiz> => {
    const response = await apiClient.post<ApiResponse<Quiz>>('/quizzes/generate', data, { timeout: GENERATION_TIMEOUT_MS });
    return response.data.data!;
  },

  list: async (): Promise<QuizSummary[]> => {
    const response = await apiClient.get<ApiResponse<QuizSummary[]>>('/quizzes');
    return response.data.data!;
  },

  get: async (quizId: string): Promise<Quiz> => {
    const response = await apiClient.get<ApiResponse<Quiz>>(`/quizzes/${quizId}`);
    return response.data.data!;
  },

  submit: async (quizId: string, answers: QuizAnswer[]): Promise<Quiz> => {
    const response = await apiClient.post<ApiResponse<Quiz>>(`/quizzes/${quizId}/submit`, { answers });
    return response.data.data!;
  },
};
