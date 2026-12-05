import type { z } from "zod";
import type { sharedComputerOperation } from "../server/shared-computers.ts";

export function executeSharedFileOperation(
  grant: { enabled: boolean; folders: Array<{ id: string; path: string; write: boolean }>; protectedPaths: string[] },
  operation: z.infer<typeof sharedComputerOperation>,
  signal: AbortSignal,
): Promise<{ content: Array<{ type: string; text: string }> }>;
