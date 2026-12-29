/** Where an app that isn't signed in learns how to (RFC 9728): the address of these tools and the one server that signs people in. */
import { getPublicOrigin, protectedResourceHandler } from "mcp-handler";
import { authServerUrl } from "./sign-in";

/** The public address of the tools. Never changes: ChatGPT and Claude both key a connection and its views on it. */
export const MCP_PATH = "/mcp";
/** Its metadata's address, as RFC 9728 forms it from the path. */
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`;

export const resourceMetadata = (req: Request): Response => protectedResourceHandler({ authServerUrls: [authServerUrl()], resourceUrl: `${getPublicOrigin(req)}${MCP_PATH}` })(req);
