import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleNodeMetadataRequest } from '../src/server/metadataHandler.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  await handleNodeMetadataRequest(req, res);
}
