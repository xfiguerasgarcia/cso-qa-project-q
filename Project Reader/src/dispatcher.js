import { requestLatestMajorRelease, requestLatestRelease, requestReleases, requestReleaseTimeline, requestReleaseDeadlineFacts, requestWorkstreams, requestIssueFacts, requestCycleTimeFacts, requestReleaseIssueSubset } from "./game-registry.js";

// Public release, factual and discovery operations available to generic integrations.
const operations = Object.freeze({ requestLatestMajorRelease, requestLatestRelease, requestReleases, requestReleaseTimeline, requestReleaseDeadlineFacts, requestWorkstreams, requestIssueFacts, requestCycleTimeFacts, requestReleaseIssueSubset });
export function getSupportedOperations() { return Object.keys(operations); }
export function dispatchRequest(request, source) {
  if (!request || typeof request !== "object" || Array.isArray(request)) throw new TypeError("A request envelope is required.");
  if (!Object.hasOwn(request, "parameters") || !request.parameters || typeof request.parameters !== "object" || Array.isArray(request.parameters)) throw new TypeError("Request parameters must be an object.");
  if (Object.keys(request).some((key) => !["operation", "parameters"].includes(key))) throw new TypeError("Unsupported request envelope parameter.");
  if (!Object.hasOwn(operations, request.operation)) throw new RangeError(`Unsupported operation: ${request.operation}`);
  return operations[request.operation](request.parameters, source);
}
