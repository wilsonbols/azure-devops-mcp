// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import {
  getAzureDevOpsInstanceLabel,
  getIdentityApiBaseUrl,
  getSearchApiBaseUrl,
  isAzureDevOpsServerUrl,
  isSameAzureDevOpsOrganization,
  isTrustedArtifactDownloadUrl,
  isTrustedPatDestination,
  resolveAzureDevOpsUrl,
} from "../../src/shared/deployment";

describe("deployment", () => {
  describe("resolveAzureDevOpsUrl", () => {
    it("builds the Azure DevOps Services URL from an organization name", () => {
      expect(resolveAzureDevOpsUrl("contoso")).toBe("https://dev.azure.com/contoso");
    });

    it("keeps an on-premises collection URL and removes trailing slashes", () => {
      expect(resolveAzureDevOpsUrl("https://ads.example.com/issasdm/")).toBe("https://ads.example.com/issasdm");
      expect(resolveAzureDevOpsUrl("http://ado.contoso:8080/tfs/DefaultCollection/")).toBe("http://ado.contoso:8080/tfs/DefaultCollection");
    });

    it("keeps an Azure DevOps Services URL that was passed as a URL", () => {
      expect(resolveAzureDevOpsUrl("https://dev.azure.com/contoso/")).toBe("https://dev.azure.com/contoso");
    });

    it("drops credentials, query strings and fragments from a server URL", () => {
      expect(resolveAzureDevOpsUrl("https://user:secret@ads.example.com/issasdm?x=1#frag")).toBe("https://ads.example.com/issasdm");
    });

    it.each(["https://ads.example.com", "https://ads.example.com/", "http://ado.contoso:8080"])("refuses a server URL without a collection path %s", (input) => {
      expect(() => resolveAzureDevOpsUrl(input)).toThrow("must include the collection path");
    });

    it("refuses a server URL that cannot be parsed %s", () => {
      expect(() => resolveAzureDevOpsUrl("https://")).toThrow("Invalid Azure DevOps server URL");
    });
  });

  describe("isAzureDevOpsServerUrl", () => {
    it.each(["https://dev.azure.com/contoso", "https://contoso.visualstudio.com", "https://x.dev.azure.com/contoso"])("treats %s as Azure DevOps Services", (url) => {
      expect(isAzureDevOpsServerUrl(url)).toBe(false);
    });

    it.each(["https://ads.example.com/issasdm", "http://ado.contoso:8080/tfs/DefaultCollection"])("treats %s as an on-premises server", (url) => {
      expect(isAzureDevOpsServerUrl(url)).toBe(true);
    });

    it.each([undefined, "", "not a url"])("treats %p as Azure DevOps Services so that the strict host allow list applies", (url) => {
      expect(isAzureDevOpsServerUrl(url)).toBe(false);
    });
  });

  describe("getSearchApiBaseUrl / getIdentityApiBaseUrl", () => {
    it("uses the dedicated hosts for Azure DevOps Services", () => {
      expect(getSearchApiBaseUrl("https://dev.azure.com/contoso")).toBe("https://almsearch.dev.azure.com/contoso");
      expect(getIdentityApiBaseUrl("https://dev.azure.com/contoso/")).toBe("https://vssps.dev.azure.com/contoso");
    });

    it("uses the collection URL itself for an on-premises server", () => {
      expect(getSearchApiBaseUrl("https://ads.example.com/issasdm")).toBe("https://ads.example.com/issasdm");
      expect(getIdentityApiBaseUrl("https://ads.example.com/issasdm/")).toBe("https://ads.example.com/issasdm");
    });
  });

  describe("isTrustedPatDestination", () => {
    it("only trusts the configured server origin for an on-premises server", () => {
      const serverUrl = "https://ads.example.com/issasdm";

      expect(isTrustedPatDestination(new URL("https://ads.example.com/issasdm/_apis/projects"), serverUrl)).toBe(true);
      expect(isTrustedPatDestination(new URL("https://ads.example.com/_apis/projects"), serverUrl)).toBe(true);
      expect(isTrustedPatDestination(new URL("http://ads.example.com/issasdm/_apis/projects"), serverUrl)).toBe(false);
      expect(isTrustedPatDestination(new URL("https://ads.example.com:8443/issasdm/_apis/projects"), serverUrl)).toBe(false);
      expect(isTrustedPatDestination(new URL("https://dev.azure.com/contoso"), serverUrl)).toBe(false);
      expect(isTrustedPatDestination(new URL("https://ads.example.com.attacker.example/issasdm"), serverUrl)).toBe(false);
    });

    it("allows plain HTTP only when the server was configured with HTTP", () => {
      const serverUrl = "http://ado.contoso:8080/tfs/DefaultCollection";

      expect(isTrustedPatDestination(new URL("http://ado.contoso:8080/tfs/DefaultCollection/_apis/projects"), serverUrl)).toBe(true);
      expect(isTrustedPatDestination(new URL("https://ado.contoso:8080/tfs/DefaultCollection/_apis/projects"), serverUrl)).toBe(false);
    });

    it("keeps the Microsoft host allow list for Azure DevOps Services", () => {
      expect(isTrustedPatDestination(new URL("https://almsearch.dev.azure.com/contoso"), "https://dev.azure.com/contoso")).toBe(true);
      expect(isTrustedPatDestination(new URL("https://dev.azure.com/org"), undefined)).toBe(true);
      expect(isTrustedPatDestination(new URL("http://dev.azure.com/org"), undefined)).toBe(false);
      expect(isTrustedPatDestination(new URL("https://ads.example.com/issasdm"), "https://dev.azure.com/contoso")).toBe(false);
    });
  });

  describe("isTrustedArtifactDownloadUrl", () => {
    it("only trusts the configured server origin for an on-premises server", () => {
      const serverUrl = "https://ads.example.com/issasdm";

      expect(isTrustedArtifactDownloadUrl(new URL("https://ads.example.com/issasdm/_apis/drop.zip"), serverUrl)).toBe(true);
      expect(isTrustedArtifactDownloadUrl(new URL("https://dev.azure.com/org/drop.zip"), serverUrl)).toBe(false);
      expect(isTrustedArtifactDownloadUrl(new URL("https://other.example.com/drop.zip"), serverUrl)).toBe(false);
    });

    it("keeps the Microsoft host allow list for Azure DevOps Services", () => {
      const serverUrl = "https://dev.azure.com/contoso";

      expect(isTrustedArtifactDownloadUrl(new URL("https://ArtProdWcus0.Artifacts.VisualStudio.com/drop.zip"), serverUrl)).toBe(true);
      expect(isTrustedArtifactDownloadUrl(new URL("http://dev.azure.com/org/drop.zip"), serverUrl)).toBe(false);
    });
  });

  describe("isSameAzureDevOpsOrganization", () => {
    it("compares organization names for Azure DevOps Services", () => {
      expect(isSameAzureDevOpsOrganization("https://dev.azure.com/contoso", "https://dev.azure.com/Contoso/project/_wiki/wikis/w")).toBe(true);
      expect(isSameAzureDevOpsOrganization("https://dev.azure.com/contoso", "https://otherorg.visualstudio.com/project/_wiki/wikis/w")).toBe(false);
      expect(isSameAzureDevOpsOrganization("https://dev.azure.com/contoso", "https://custom.example.com/project/_wiki/wikis/w")).toBe(false);
    });

    it("requires the same origin and a path under the collection for an on-premises server", () => {
      const serverUrl = "https://ads.example.com/issasdm";

      expect(isSameAzureDevOpsOrganization(serverUrl, "https://ads.example.com/issasdm/project/_wiki/wikis/w?pagePath=%2FHome")).toBe(true);
      expect(isSameAzureDevOpsOrganization(serverUrl, "https://ads.example.com/issasdm-other/project/_wiki/wikis/w")).toBe(false);
      expect(isSameAzureDevOpsOrganization(serverUrl, "https://ads.example.com/project/_wiki/wikis/w")).toBe(false);
      expect(isSameAzureDevOpsOrganization(serverUrl, "http://ads.example.com/issasdm/project/_wiki/wikis/w")).toBe(false);
      expect(isSameAzureDevOpsOrganization(serverUrl, "https://other.example.com/issasdm/project/_wiki/wikis/w")).toBe(false);
    });

    it("rejects URLs that cannot be parsed", () => {
      expect(isSameAzureDevOpsOrganization("https://ads.example.com/issasdm", "not a url")).toBe(false);
    });
  });

  describe("getAzureDevOpsInstanceLabel", () => {
    it("returns the organization name for Azure DevOps Services and the origin for a server", () => {
      expect(getAzureDevOpsInstanceLabel("https://dev.azure.com/contoso")).toBe("contoso");
      expect(getAzureDevOpsInstanceLabel("https://ads.example.com/issasdm")).toBe("https://ads.example.com");
      expect(getAzureDevOpsInstanceLabel("not a url")).toBe("not a url");
    });
  });
});
