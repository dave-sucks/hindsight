import { metadataCorsOptionsRequestHandler } from "mcp-handler";

export { resourceMetadata as GET } from "@/lib/mcp/resource";
export const OPTIONS = metadataCorsOptionsRequestHandler();
