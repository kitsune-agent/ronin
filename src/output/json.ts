import { AnalysisResult } from '../analyzer';

export function renderJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}
