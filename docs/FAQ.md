# Frequently Asked Questions

Before you get started, ensure you follow the steps in the `README.md` file. This will help you get up and running and connected to your Azure DevOps organization.

## Does the MCP Server support both Azure DevOps Services and on-premises deployments?

The local MCP server supports both. For Azure DevOps Services, pass your organization name. For a privately hosted Azure DevOps Server, pass the collection URL (for example `https://your-server/tfs/DefaultCollection`) and authenticate with a personal access token created on that server; see [On-premises Azure DevOps Server](../README.md#on-premises-azure-devops-server-local-server). Some tools depend on services that Azure DevOps Server does not offer: `repo_search_commits` is not available, and the search tools require the Search extension to be installed and configured on your server. The remote MCP Server at `mcp.dev.azure.com` only works with Azure DevOps Services.

## Can I connect to more than one organization at a time?

No, you can connect to only one organization at a time. However, you can switch organizations as needed.

## Can I set a default project instead of fetching the list every time?

Currently, you need to fetch the list of projects so the LLM has context about the project name or ID. We plan to improve this experience in the future by leveraging prompts. In the meantime, you can set a default project name in your `copilot-instructions.md` file.

## Are PAT's supported?

Yes. Personal Access Tokens (PATs) are supported through the `pat` authentication type. See [Authentication](./GETTINGSTARTED.md#authentication) for setup instructions, including the required base64 encoding format.

## Is there a remote supported version of the MCP Server?

At this time, only the local version of the MCP Server is supported.

## Are personal accounts supported?

Unfortunately, personal accounts are not supported. To maintain a higher level of authentication and security, your account must be backed by Entra ID. If you receive an error message like this, it means you are using a personal account.

![image of login error for personal accounts](./media/personal-accounts-error.png)

## When will a remote Azure DevOps MCP Server be available?

We receive this question frequently. The good news is that work is currently underway. Development began in early January 2026. Once we can provide a reliable timeline, we will publish it on the public [Azure DevOps roadmap](https://learn.microsoft.com/en-us/azure/devops/release-notes/features-timeline).
