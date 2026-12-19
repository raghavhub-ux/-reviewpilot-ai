import type { Snippet, Report, Repo, PullRequest } from "@/lib/models";

// Future server-side ports. Implementations must authorize each workspace and repository.
export type Scope = { userId: string; workspaceId: string };
export interface SourceControl {
  listRepositories(scope: Scope): Promise<Repo[]>;
  listPullRequests(scope: Scope, repo: string): Promise<PullRequest[]>;
}
export interface ReviewStore {
  history(scope: Scope): Promise<Report[]>;
  save(scope: Scope, report: Report): Promise<void>;
}
export type ContextChunk = { path: string; revision: string; content: string };
export interface ContextIndex {
  upsert(scope: Scope, repo: string, chunks: ContextChunk[]): Promise<void>;
  retrieve(scope: Scope, input: Snippet): Promise<ContextChunk[]>;
}
export interface ReviewEngine {
  review(
    input: Snippet,
    context: ContextChunk[],
  ): Promise<Pick<Report, "findings" | "score">>;
}
