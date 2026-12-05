export const WORKING_FOLDER_SOURCES = ["local", "cloud", "googleDrive", "cloudDrive"] as const;
export type WorkingFolderSource = (typeof WORKING_FOLDER_SOURCES)[number];

export interface WorkingFolder {
  source: WorkingFolderSource;
  path: string;
  account?: string;
}

export interface WorkingFolderListing {
  path: string;
  directories: string[];
  truncated: boolean;
}
