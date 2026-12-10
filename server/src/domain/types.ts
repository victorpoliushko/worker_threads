// Domain types of the proofreading engine.

export type IssueType =
  | 'spelling'
  | 'double-space'
  | 'space-before-punct'
  | 'missing-space-after-punct'
  | 'hyphen-dash'
  | 'straight-quotes'
  | 'ellipsis'
  | 'repeated-word';

export const ISSUE_TYPES: IssueType[] = [
  'spelling',
  'double-space',
  'space-before-punct',
  'missing-space-after-punct',
  'hyphen-dash',
  'straight-quotes',
  'ellipsis',
  'repeated-word',
];

export type IssueCounts = Record<IssueType, number>;

export interface Chapter {
  index: number;
  title: string;
  text: string;
}

export interface Issue {
  type: IssueType;
  chapter: number;
  offset: number;
  excerpt: string;
  suggestion: string;
}

/** Result of proofreading one chapter (one unit of work). */
export interface ChapterReport {
  chapter: number;
  words: number;
  chars: number;
  counts: IssueCounts;
  samples: Issue[];
}

/** Merged result of the whole manuscript. */
export interface ProofSummary {
  chapters: number;
  words: number;
  chars: number;
  counts: IssueCounts;
  totalIssues: number;
  samples: Issue[];
  checksum: string;
}
