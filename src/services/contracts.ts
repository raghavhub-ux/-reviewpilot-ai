import type { ReviewInput, Analysis } from "@/lib/models";

export interface ReviewEngine {
  review(input: ReviewInput, signal: AbortSignal): Promise<Analysis>;
}
