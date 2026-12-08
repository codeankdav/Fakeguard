export type AnalysisModality = "text" | "url";
export type InferenceOutcome = "supported" | "inconclusive" | "unavailable" | "contradicted";
export type TaskType = "text_credibility" | "url_content_assessment";

export interface InferenceModelIdentity {
  provider: string;
  modelName: string;
  returnedModel?: string;
  modality: AnalysisModality;
  taskType: TaskType;
  version: string;
}

export interface InferenceAdapterInput {
  analysisId: string;
  jobId: string;
  modality: AnalysisModality;
  taskType: TaskType;
  content?: string;
  url?: string;
  title?: string;
  signal?: AbortSignal;
}

export interface InferenceAdapterResult {
  analysisId: string;
  jobId: string;
  modality: AnalysisModality;
  taskType: TaskType;
  outcome: InferenceOutcome;
  finding: string | null;
  rawScore: number | null;
  scoreType: string | null;
  calibratedProbability: null;
  evidence: string[];
  limitations: string[];
  unavailableReason: string | null;
  modelIdentity: InferenceModelIdentity | null;
  resultSchemaVersion: string;
}
