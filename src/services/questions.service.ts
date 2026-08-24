import { ApiEnvelope, apiClient } from "../api/client";
import { Question } from "../types";
import { ApiQuestion, BulkQuestionPayload, mapApiQuestion } from "./apiTypes";

export const questionsService = {
  bulkCreate: async (payload: BulkQuestionPayload) => {
    const { data } = await apiClient.post<ApiEnvelope<ApiQuestion[]>>("/questions/bulk", payload);
    return data.data;
  },
  fetchBulk: async (questionIds: string[]) => {
    if (!questionIds.length) return [];
    const { data } = await apiClient.post<ApiEnvelope<ApiQuestion[]>>("/questions/fetchBulk", { question_ids: questionIds });
    const questions = Array.isArray(data.data) ? data.data : [];
    const questionsById = new Map(questions.map((question) => [question.id, question]));
    return questionIds
      .map((id) => questionsById.get(id))
      .filter((question): question is ApiQuestion => Boolean(question))
      .map(mapApiQuestion);
  },
  update: async (id: string, payload: BulkQuestionPayload["questions"][number]) => {
    const { data } = await apiClient.put<ApiEnvelope<ApiQuestion>>(`/questions/${id}`, payload);
    return mapApiQuestion(data.data);
  },
  remove: async (id: string) => {
    await apiClient.delete(`/questions/${id}`);
  }
};

export const questionToBulkPayload = (question: Question, testId: string, subjectId: string): BulkQuestionPayload["questions"][number] => ({
  type: "mcq",
  question: question.text,
  option1: question.options[0],
  option2: question.options[1],
  option3: question.options[2],
  option4: question.options[3],
  correct_option: `option${question.correctOption + 1}`,
  explanation: question.explanation,
  difficulty: question.difficulty === "Difficult" ? "hard" : question.difficulty.toLowerCase(),
  test_id: testId,
  subject: subjectId,
  topic: question.topic || undefined,
  sub_topic: question.subTopic || undefined,
  media_url: question.mediaUrl
});
