import { getCreatorSession } from "./auth";
import { getCreatorSessionVersion } from "./db";
import type { CreatorSession } from "./types";

export async function getValidatedSession(): Promise<CreatorSession | null> {
  return getCreatorSession((creatorId) => getCreatorSessionVersion(creatorId));
}
