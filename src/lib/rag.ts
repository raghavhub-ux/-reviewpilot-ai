export type Source = {
  id: string;
  repo: string;
  sha: string;
  path: string;
  start: number;
  end: number;
  text: string;
  findings: string[];
};
export type Evidence = {
  status: "used" | "empty" | "unavailable" | "outdated";
  sources: Source[];
};
export type IndexState = {
  status: string;
  commit_sha: string | null;
  updated_at: string;
  cursor: number;
  total: number;
  chunks: number;
  files: number;
  reused: number;
  message: string | null;
};
export type IndexInfo = {
  repo: number;
  name: string;
  ready: IndexState | null;
  latest: IndexState | null;
  usable: boolean;
  outdated: boolean;
  pr: boolean;
  pending: boolean;
  access: boolean;
};
export type IndexList = { enabled: boolean; indexes: IndexInfo[] };
