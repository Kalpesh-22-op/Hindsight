/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Language = 'Python' | 'JavaScript' | 'TypeScript' | 'C' | 'C++' | 'Java' | 'Go' | 'Rust' | 'Kotlin' | 'Swift';

export interface UserHistory {
  uid: string;
  mistakeHistory: string[];
  languagesWithProficiency: Record<Language, number>; // 0-100
  behaviorData: string;
  attemptHistory: {
    problemId: string;
    language: Language;
    timestamp: number;
    success: boolean;
    mistakes: string[];
  }[];
  weakTopics: string[];
}

export interface MistakeAnalysis {
  type: 'Syntax' | 'Logic' | 'Algorithm';
  languageSpecificIssue: string;
  efficiencyLevel: 'Low' | 'Medium' | 'High';
  hindsightInsight: {
    status: 'Repeated' | 'New' | 'Improved' | 'Regressed';
    crossLanguagePattern: string;
  };
  debuggingSteps: string[];
  personalizedHint: string;
  improvementSuggestion: string;
  predictiveWarning?: string;
}

export interface Problem {
  id: string;
  title: string;
  statement: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  initialCode: Record<Language, string>;
  createdBy: string;
  createdAt: number;
}
