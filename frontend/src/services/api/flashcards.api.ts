import apiClient, { GENERATION_TIMEOUT_MS } from './client';
import type { ApiResponse, FlashcardDeck, FlashcardDeckDetail, FlashcardOutcome, StudySource } from '../../types';

export const flashcardsApi = {
  generate: async (data: StudySource & { cardCount: number }): Promise<FlashcardDeckDetail> => {
    const response = await apiClient.post<ApiResponse<FlashcardDeckDetail>>('/flashcards/generate', data, {
      timeout: GENERATION_TIMEOUT_MS,
    });
    return response.data.data!;
  },

  list: async (): Promise<FlashcardDeck[]> => {
    const response = await apiClient.get<ApiResponse<FlashcardDeck[]>>('/flashcards');
    return response.data.data!;
  },

  get: async (deckId: string): Promise<FlashcardDeckDetail> => {
    const response = await apiClient.get<ApiResponse<FlashcardDeckDetail>>(`/flashcards/${deckId}`);
    return response.data.data!;
  },

  review: async (deckId: string, cardId: string, outcome: FlashcardOutcome): Promise<void> => {
    await apiClient.post(`/flashcards/${deckId}/cards/${cardId}/review`, { outcome });
  },

  delete: async (deckId: string): Promise<void> => {
    await apiClient.delete(`/flashcards/${deckId}`);
  },
};
