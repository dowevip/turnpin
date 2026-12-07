export type ChatGPTPromptVaultItem = {
  id: string;
  title: string;
  content: string;
  tags: string[];
  favorite: boolean;
  usageCount?: number;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export type ChatGPTPromptVaultExport = {
  format: 'chatgpt-ether.prompt-vault.v1';
  exportedAt: string;
  prompts: ChatGPTPromptVaultItem[];
};
