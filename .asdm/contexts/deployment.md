# 部署配置

## 概述

本文档描述本工作区的交付方式、CI/CD 流水线、运行环境配置和发布流程。本仓库不部署任何服务端基础设施：交付物是一个发布到 npm 的包，由用户的 MCP 客户端在本机通过 `stdio` 启动。

## 部署架构

### 架构图

```mermaid
flowchart TB
    subgraph Dev["开发环境"]
        Local["开发者本机或开发容器<br/>Node.js 24"]
    end

    subgraph GitHub["GitHub 仓库"]
        PR["Pull Request"]
        Main["main 分支"]
        Tag["标签 vX.Y.Z"]
    end

    subgraph CI["GitHub Actions"]
        Build["build.yml<br/>构建、校验、测试"]
        Static["静态检查、CodeQL、依赖审查"]
        Version["version-update.yml<br/>更新版本号"]
        Release["release.yml<br/>正式发布"]
        Nightly["pre-release.yml<br/>每夜预发布"]
    end

    subgraph ADO["Azure Pipelines"]
        Weekly[".azuredevops/pipelines/release.yml<br/>每周签名发布"]
    end

    subgraph NPM["npm 注册表"]
        Latest["@azure-devops/mcp<br/>latest"]
        Next["@azure-devops/mcp<br/>next、nightly"]
    end

    Client["用户的 MCP 客户端<br/>npx -y @azure-devops/mcp"]
    Remote["Azure DevOps 服务<br/>dev.azure.com"]

    Local --> PR
    PR --> Build
    PR --> Static
    PR --> Version
    PR --> Main
    Main --> Build
    Version --> Tag
    Tag --> Release
    Main --> Nightly
    Main --> Weekly
    Release --> Latest
    Nightly --> Next
    Weekly --> Latest
    Latest --> Client
    Next --> Client
    Client <--> Remote
```

### 组成部分

| 组成部分                            | 用途                                                              | 技术                                     |
| ----------------------------------- | ----------------------------------------------------------------- | ---------------------------------------- |
| npm 包 `@azure-devops/mcp`          | 本仓库唯一的交付物                                                | TypeScript，编译为 `dist/`               |
| 可执行入口 `mcp-server-azuredevops` | MCP 客户端启动的进程                                              | `dist/index.js`，通过 `stdio` 通信       |
| GitHub Actions                      | 持续集成与发布到 npm                                              | Node.js 24                               |
| Azure Pipelines 发布流水线          | 带代码签名的每周发布                                              | Node.js 20，ESRP 签名                    |
| 开发容器                            | 统一的开发环境                                                    | TypeScript/Node 镜像，Node 24，Azure CLI |
| 远程 MCP Server                     | 微软托管的服务，地址为 `https://mcp.dev.azure.com/{organization}` | 不由本仓库构建                           |

### 与通用部署模板的差异

本仓库没有自建的服务端、数据库、容器镜像、Kubernetes 清单或基础设施即代码文件。以下内容在通用部署文档中常见，但本仓库不涉及：环境配置目录、Dockerfile、Terraform、监控指标、告警规则、备份与恢复。

## 环境配置

### 运行环境要求

| 项目                       | 要求                                                           |
| -------------------------- | -------------------------------------------------------------- |
| Node.js                    | 本地运行需 20 及以上；CI 与开发容器使用 24                     |
| 包管理器                   | npm                                                            |
| Azure Pipelines 发布流水线 | Node.js 20                                                     |
| 可选依赖                   | `@azure/msal-node-extensions`（用于凭据持久化），依赖 `keytar` |

### 运行时配置

服务没有配置文件，全部配置来自命令行参数和环境变量。

| 配置项                            | 类型             | 说明                                           |
| --------------------------------- | ---------------- | ---------------------------------------------- |
| `organization`                    | 位置参数（必填） | Azure DevOps 组织名                            |
| `-d` / `--domains`                | 参数             | 启用的工具域，默认 `all`                       |
| `-a` / `--authentication`         | 参数             | `interactive`、`azcli`、`env`、`envvar`、`pat` |
| `-t` / `--tenant`                 | 参数             | 租户 ID                                        |
| `PERSONAL_ACCESS_TOKEN`           | 环境变量         | `pat` 模式下的 Base64 编码 PAT                 |
| `ADO_MCP_AUTH_TOKEN`              | 环境变量         | `envvar` 模式下的令牌                          |
| `LOG_LEVEL`                       | 环境变量         | 日志级别                                       |
| `ado_mcp_project`、`ado_mcp_team` | 环境变量         | 默认项目与团队                                 |

各配置项的详细说明见 `data-models.md` 的"运行配置模型"。

### 本地开发环境

使用仓库自带的开发容器可以一键获得完整的开发环境，`.devcontainer/devcontainer.json` 的主要设置：

- 镜像：`mcr.microsoft.com/devcontainers/typescript-node:dev-24`
- 特性：Node 24、Azure CLI
- 硬件要求：2 核 CPU、8 GB 内存
- 创建后执行的命令：`rm -f .npmrc && npm install && npm install -g . ; az login --use-device-code`
- 远程用户：`node`

不用开发容器时，手动准备环境：

```bash
# 安装依赖（prepare 钩子会自动构建并启用 husky）
npm install

# 全局安装，使 mcp-server-azuredevops 命令可用
npm install -g .

# 登录 Azure CLI（azcli 认证方式需要）
az login
```

仓库中的 `mcp.json` 与 `.vscode/mcp.json` 是本地调试用的 MCP 客户端配置，二者内容相同：以 `mcp-server-azuredevops` 为命令、启动时提示输入组织名、`LOG_LEVEL` 为 `debug`。因此本地调试前需要先全局安装本包。

## 持续集成

### 触发条件与工作流

| 工作流                 | 文件                                      | 触发条件                                   | 运行环境                  |
| ---------------------- | ----------------------------------------- | ------------------------------------------ | ------------------------- |
| Build MCP Server       | `.github/workflows/build.yml`             | 推送到 `main`、针对 `main` 的 PR           | `windows-latest`，Node 24 |
| CodeQL Advanced        | `.github/workflows/codeql.yml`            | 推送到 `main`、针对 `main` 的 PR、每周定时 | `windows-latest`          |
| Dependency review      | `.github/workflows/dependency-review.yml` | 针对 `main` 的 PR                          | `windows-latest`          |
| Update Package Version | `.github/workflows/version-update.yml`    | PR 打开、编辑、添加或移除标签              | `windows-latest`，Node 24 |

### Build 工作流

`build.yml` 包含两个作业。

`build` 作业的步骤：

1. 检出代码，并删除 `.npmrc`（改用公共注册表做非发布构建）。
2. 使用 Node 24 执行 `npm ci`。
3. `npm run build`。
4. `npm run validate-tools`，校验工具名与参数名。
5. `npm test`，并输出覆盖率摘要。
6. 把 `coverage/lcov.info` 上传到 Codecov（上传失败不影响构建结果）。
7. 通过 `npx mcp-server-azuredevops` 验证服务能启动并输出用法信息。

`static-code-analysis` 作业的步骤：

1. `npm run eslint`。
2. `npm run format-check`。
3. 校验 `src/version.ts` 与 `package.json` 的版本一致，以及 `package-lock.json` 是最新的。做法是在构建后检查这两个文件是否有差异，有差异则失败。

### 安全检查

- CodeQL 分析 `actions` 与 `javascript-typescript` 两种语言。
- 依赖审查会检查 PR 中变更的依赖是否有已知漏洞，并在 PR 中给出摘要。
- 各工作流使用的第三方 Action 均以提交哈希固定版本。
- 多数作业启用了 `step-security/harden-runner`，出站流量策略为 `audit`。

### 依赖自动更新

`.github/dependabot.yml` 的配置：

| 生态系统       | 频率 | 冷却期                                               | 其他设置                                        |
| -------------- | ---- | ---------------------------------------------------- | ----------------------------------------------- |
| npm            | 每天 | 默认 8 天，主版本 15 天，次版本 10 天，补丁版本 8 天 | 同时最多 2 个 PR，提交信息前缀 `[dependencies]` |
| GitHub Actions | 每周 | 默认 7 天                                            | 所有 Action 合并为一个 PR                       |

## 发布流程

### 版本号管理

版本号在 `package.json` 的 `version` 字段中维护，并同步到 `src/version.ts` 的 `packageVersion`。`src/version.ts` 由 `npm run prebuild` 生成，CI 会检查它与 `package.json` 是否一致。

版本号的递增由 `version-update.yml` 在 PR 上自动完成：

1. PR 带有 `minor` 或 `patch` 标签时，工作流才会执行。
2. 工作流执行 `npm version <类型>`，更新 `package.json` 并创建 `vX.Y.Z` 形式的标签。
3. 同步更新 `src/version.ts`。
4. 把 `src/version.ts` 的变更追加到 PR 的提交中，然后推送到 `main`。

因此修改 `package.json` 中的版本号应通过给 PR 添加 `minor` 或 `patch` 标签来完成，而不是手动编辑。

### 发布渠道

| 渠道         | 工作流                               | 触发条件                   | 发布版本                        | npm 标签          |
| ------------ | ------------------------------------ | -------------------------- | ------------------------------- | ----------------- |
| 正式发布     | `.github/workflows/release.yml`      | 推送 `v*` 标签，或手动触发 | `package.json` 中的版本         | `latest`（默认）  |
| 每夜预发布   | `.github/workflows/pre-release.yml`  | 每天 22:00 UTC，或手动触发 | `<当前版本>-nightly.<yyyyMMdd>` | `nightly`、`next` |
| 每周签名发布 | `.azuredevops/pipelines/release.yml` | 每周一 00:00 UTC           | `package.json` 中的版本         | 默认标签          |

### 正式发布

`release.yml` 在 `ubuntu-latest` 上执行，使用 OIDC 认证发布到 npm：

1. 检出代码。
2. 使用 Node 24，并配置 npm 注册表地址。
3. 升级到最新版 npm（发布证明功能要求 npm 11.5.1 及以上）。
4. `npm ci`。
5. `npm run build --if-present`。
6. `npm test`。
7. `npm publish --provenance`。

该工作流需要 `id-token: write` 权限以启用 OIDC。

### 每夜预发布

`pre-release.yml` 在 `windows-latest` 上执行：

1. 检出代码，安装依赖，构建并运行测试。
2. 把版本号改为 `<当前版本>-nightly.<当天日期>`，不创建 git 标签。
3. `npm publish --access public --tag nightly --tag next --provenance`。

用户可以在 MCP 客户端配置中把 `@azure-devops/mcp` 换成 `@azure-devops/mcp@next` 来使用每夜构建。

### 每周签名发布

`.azuredevops/pipelines/release.yml` 是 Azure Pipelines 定义，在 `windows-latest` 上执行：

1. 使用 Node 20。
2. 通过 `.npmrc` 向 npm 注册表认证。
3. `npm ci` 与 `npm run build`。
4. 使用 ESRP 对 `*.js` 与 `*.ts` 文件进行代码签名并验证。
5. 发布到公共 npm 注册表。

该流水线依赖 `.npmrc` 文件和名为 `ESRP Service` 的服务连接，这些不在仓库中，属于微软内部发布环境的配置。

### 发布流程图

```mermaid
sequenceDiagram
    participant D as 开发者
    participant PR as Pull Request
    participant V as version-update.yml
    participant M as main 分支
    participant R as release.yml
    participant N as npm

    D->>PR: 提交 PR 并添加 minor 或 patch 标签
    PR->>PR: CI 构建、测试、静态检查
    PR->>V: PR 事件触发
    V->>V: npm version 并更新 src/version.ts
    V->>M: 推送提交与标签 vX.Y.Z
    V->>R: 标签推送触发
    R->>R: 安装依赖、构建、测试
    R->>N: npm publish --provenance
    N-->>D: @azure-devops/mcp@latest 可用
```

## 构建产物

`npm run build` 的结果输出到 `dist/`，这是 npm 包中唯一发布的内容（`package.json` 的 `files` 字段为 `["dist"]`）。

构建过程：

1. `prebuild`：从 `package.json` 读取版本号，生成 `src/version.ts` 并用 Prettier 格式化。
2. `tsc`：把 `src/` 编译到 `dist/`。
3. `shx chmod +x dist/*.js`：给入口脚本添加可执行权限。

## 本地验证

发布前可以在本地验证包的行为：

```bash
# 构建并运行全部检查
npm run build
npm run validate-tools
npm test
npm run eslint
npm run format-check

# 直接启动服务
node dist/index.js <organization>

# 用 MCP Inspector 调试
npm run inspect
```

`npm run inspect` 使用 `@modelcontextprotocol/inspector@0.21.0` 启动检查器，并设置 `ALLOWED_ORIGINS=http://127.0.0.1:6274`。

## 验证已发布的包

用户侧的安装方式，可用于确认发布结果：

```json
{
  "servers": {
    "ado": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@azure-devops/mcp@latest", "{organization}"]
    }
  }
}
```

把 `@latest` 换成 `@next` 或具体的版本号（如 `@2.11.1`）可以验证对应的发布渠道。

## 发布检查清单

仓库没有定义正式的发布检查清单。以下各项来自 CI 与发布工作流实际执行的检查：

| 检查项                                      | 执行位置                 |
| ------------------------------------------- | ------------------------ |
| 构建成功                                    | CI、正式发布、每夜预发布 |
| 工具名与参数名合规                          | CI                       |
| 全部测试通过，覆盖率不低于 40%              | CI、正式发布、每夜预发布 |
| ESLint 与格式检查通过                       | CI                       |
| `src/version.ts` 与 `package.json` 版本一致 | CI                       |
| `package-lock.json` 为最新                  | CI                       |
| 服务可以通过 `npx` 启动并输出用法           | CI                       |
| CodeQL 与依赖审查无阻断问题                 | PR                       |
| PR 带有 `minor` 或 `patch` 标签             | `version-update.yml`     |

## 回滚与故障处理

### 回滚

仓库没有定义回滚工作流。由于交付物是 npm 包，已发布的版本无法通过本仓库的流水线撤回；用户可以在客户端配置中固定到指定的版本号来规避有问题的版本。

### 常见问题

| 问题                                                   | 原因与处理方式                                                                                      |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| CI 报 `Version mismatch detected`                      | `src/version.ts` 与 `package.json` 版本不一致，运行 `npm run build` 后提交更新后的 `src/version.ts` |
| CI 提示需要运行 `npm install` 更新 `package-lock.json` | 修改了 `package.json` 后没有更新锁文件，运行 `npm install` 并提交                                   |
| PR 合并后版本号没有变化                                | PR 没有 `minor` 或 `patch` 标签                                                                     |
| 推送标签后没有发布                                     | `release.yml` 只由 `v*` 形式的标签触发，确认标签名以 `v` 开头                                       |
| `npm publish` 认证失败                                 | 正式发布使用 OIDC，需要 `id-token: write` 权限，并且 npm 版本不低于 11.5.1                          |
| Azure Pipelines 发布失败                               | 检查 `.npmrc` 与 `ESRP Service` 服务连接是否存在                                                    |

## 注意事项

- `server.json` 中的包标识为 `@microsoft/azure-devops`、版本为 `2.4.0`，与 `package.json` 中的 `@azure-devops/mcp`、`2.11.1` 不一致。发布与安装以 `package.json` 为准。
- `README.md` 说明官方推荐使用远程 MCP Server，本地服务器仍受支持，但新功能开发以远程服务器为主。

---

_本上下文文件由 Context Builder 工具集维护。构建或发布流程发生变化时，使用 `/asdm-context-update` 进行更新。_
