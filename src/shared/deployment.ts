// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { getOrgFromUrl } from "../utils.js";

const servicesPatHosts = new Set(["dev.azure.com", "vssps.dev.azure.com", "almsearch.dev.azure.com"]);
const servicesArtifactHosts = new Set(["dev.azure.com"]);
const servicesArtifactHostSuffixes = [".dev.azure.com", ".visualstudio.com"];

function parseUrl(url: string): URL {
  try {
    return new URL(url);
  } catch {
    throw new Error(`Invalid Azure DevOps URL '${url}'.`);
  }
}

function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * 获取 Azure DevOps Services 地址中的组织名（路径第一段），例如
 * `https://dev.azure.com/contoso` 返回 `contoso`。
 *
 * @param url Azure DevOps Services 的组织地址
 * @returns 组织名，地址中没有路径时返回空字符串
 */
function getServicesOrganization(url: string): string {
  return parseUrl(url).pathname.split("/").filter(Boolean)[0] ?? "";
}

/**
 * 判断地址是否指向私有化部署的 Azure DevOps Server。
 *
 * 只有 Azure DevOps Services 的地址（`dev.azure.com`、`*.dev.azure.com`、`*.visualstudio.com`）
 * 会被识别为云端服务，其余合法的 HTTP(S) 地址一律视为私有化部署；无法解析的地址不视为私有化部署，
 * 以便调用方继续套用云端的最严格限制。
 *
 * @param url Azure DevOps 组织或集合的基址
 * @returns 私有化部署时返回 true，否则返回 false
 */
function isAzureDevOpsServerUrl(url: string | undefined): boolean {
  if (!url || getOrgFromUrl(url) !== null) {
    return false;
  }
  try {
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * 把命令行传入的 organization 参数解析为 Azure DevOps 的基址。
 *
 * - 组织名（如 `contoso`）会转换为 `https://dev.azure.com/contoso`；
 * - 以 `http://` 或 `https://` 开头的地址视为私有化部署的 Azure DevOps Server 集合地址，原样使用。
 *
 * @param organization 组织名或服务器集合地址
 * @returns 去掉末尾斜杠的基址
 */
function resolveAzureDevOpsUrl(organization: string): string {
  if (!/^https?:\/\//i.test(organization)) {
    return `https://dev.azure.com/${organization}`;
  }

  let url: URL;
  try {
    url = new URL(organization);
  } catch {
    throw new Error(`Invalid Azure DevOps server URL '${organization}'.`);
  }
  if (!trimTrailingSlashes(url.pathname)) {
    throw new Error(`Azure DevOps server URL '${organization}' must include the collection path, for example https://server/tfs/DefaultCollection.`);
  }
  return `${url.origin}${trimTrailingSlashes(url.pathname)}`;
}

/**
 * 获取搜索接口（代码、Wiki、工作项搜索）的基址。
 *
 * Azure DevOps Services 的搜索接口部署在独立的 `almsearch.dev.azure.com` 上，
 * 私有化部署则直接使用集合地址。
 *
 * @param serverUrl 当前连接的组织或集合地址
 * @returns 搜索接口基址（不含末尾斜杠）
 */
function getSearchApiBaseUrl(serverUrl: string): string {
  if (isAzureDevOpsServerUrl(serverUrl)) {
    return trimTrailingSlashes(serverUrl);
  }
  return `https://almsearch.dev.azure.com/${getServicesOrganization(serverUrl)}`;
}

/**
 * 获取身份（Identities）接口的基址。
 *
 * Azure DevOps Services 的身份接口部署在独立的 `vssps.dev.azure.com` 上，
 * 私有化部署则直接使用集合地址。
 *
 * @param serverUrl 当前连接的组织或集合地址
 * @returns 身份接口基址（不含末尾斜杠）
 */
function getIdentityApiBaseUrl(serverUrl: string): string {
  if (isAzureDevOpsServerUrl(serverUrl)) {
    return trimTrailingSlashes(serverUrl);
  }
  return `https://vssps.dev.azure.com/${getServicesOrganization(serverUrl)}`;
}

/**
 * 私有化部署下，判断请求地址是否指向当前连接的服务器。
 *
 * 要求协议、主机和端口完全一致；是否属于私有化部署由 `serverUrl` 决定。
 *
 * @param requestUrl 即将发起的请求地址
 * @param serverUrl 当前连接的服务器集合地址
 * @returns 两者指向同一台服务器时返回 true
 */
function isSameAzureDevOpsServer(requestUrl: URL, serverUrl: string): boolean {
  return isAzureDevOpsServerUrl(serverUrl) && requestUrl.origin === parseUrl(serverUrl).origin;
}

/**
 * 判断是否允许把个人访问令牌（PAT）发送到指定地址。
 *
 * - 私有化部署：只允许发往当前连接的服务器（协议、主机、端口完全一致）；
 * - Azure DevOps Services：只允许通过 HTTPS 发往微软官方的 Azure DevOps 主机。
 *
 * @param requestUrl 即将发起的请求地址
 * @param serverUrl 当前连接的组织或服务器集合地址
 * @returns 允许发送时返回 true
 */
function isTrustedPatDestination(requestUrl: URL, serverUrl: string | undefined): boolean {
  if (isAzureDevOpsServerUrl(serverUrl)) {
    return isSameAzureDevOpsServer(requestUrl, serverUrl as string);
  }
  const hostname = requestUrl.hostname.toLowerCase();
  return requestUrl.protocol === "https:" && (servicesPatHosts.has(hostname) || hostname.endsWith(".visualstudio.com"));
}

/**
 * 判断构建制品的下载地址是否受信任，避免把访问令牌发送到其他主机。
 *
 * - 私有化部署：只信任当前连接的服务器；
 * - Azure DevOps Services：只信任通过 HTTPS 访问的微软官方主机。
 *
 * @param downloadUrl 构建制品的下载地址
 * @param serverUrl 当前连接的组织或服务器集合地址
 * @returns 受信任时返回 true
 */
function isTrustedArtifactDownloadUrl(downloadUrl: URL, serverUrl: string): boolean {
  if (isAzureDevOpsServerUrl(serverUrl)) {
    return isSameAzureDevOpsServer(downloadUrl, serverUrl);
  }
  const hostname = downloadUrl.hostname.toLowerCase();
  return downloadUrl.protocol === "https:" && (servicesArtifactHosts.has(hostname) || servicesArtifactHostSuffixes.some((suffix) => hostname.endsWith(suffix)));
}

/**
 * 判断用户提供的地址是否属于当前连接的 Azure DevOps 组织或集合。
 *
 * Azure DevOps Services 比较组织名；私有化部署要求协议、主机、端口一致，
 * 并且路径位于当前集合之下。无法识别的地址一律视为不匹配。
 *
 * @param serverUrl 当前连接的组织或服务器集合地址
 * @param candidateUrl 用户提供的 Azure DevOps 页面地址
 * @returns 属于同一组织或集合时返回 true
 */
function isSameAzureDevOpsOrganization(serverUrl: string, candidateUrl: string): boolean {
  const serverOrganization = getOrgFromUrl(serverUrl);
  if (serverOrganization) {
    return getOrgFromUrl(candidateUrl) === serverOrganization;
  }

  if (!isAzureDevOpsServerUrl(serverUrl)) {
    return false;
  }

  try {
    const server = parseUrl(serverUrl);
    const candidate = parseUrl(candidateUrl);
    const collectionPath = trimTrailingSlashes(server.pathname);
    return server.origin === candidate.origin && (candidate.pathname === collectionPath || candidate.pathname.startsWith(`${collectionPath}/`));
  } catch {
    return false;
  }
}

/**
 * 获取用于日志和错误提示的组织或服务器标识。
 *
 * @param serverUrl 当前连接的组织或服务器集合地址
 * @returns Azure DevOps Services 返回组织名，私有化部署返回服务器来源（协议、主机、端口）
 */
function getAzureDevOpsInstanceLabel(url: string): string {
  const organization = getOrgFromUrl(url);
  if (organization) {
    return organization;
  }
  try {
    return parseUrl(url).origin;
  } catch {
    return url;
  }
}

export {
  getAzureDevOpsInstanceLabel,
  getIdentityApiBaseUrl,
  getSearchApiBaseUrl,
  isAzureDevOpsServerUrl,
  isSameAzureDevOpsOrganization,
  isTrustedArtifactDownloadUrl,
  isTrustedPatDestination,
  resolveAzureDevOpsUrl,
};
