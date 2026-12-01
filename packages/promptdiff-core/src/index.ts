export const CORE_VERSION = '0.1.0';

export interface PromptVersion {
  id: string;
  promptId: string;
  version: number;
  text: string;
  tags: string[];
  createdAt: string;
}

export function coreInfo(): { name: string; version: string } {
  return { name: 'promptdiff-core', version: CORE_VERSION };
}
