# 系统架构

## 概述

本文档描述本工作区的整体架构、设计决策和技术模式。本仓库是一个单进程的 MCP 服务器：它在 AI Agent 与 Azure DevOps REST API 之间充当薄封装层，负责认证、工具注册、参数校验和响应包装，高层推理由调用方的 Agent 完成。

## 架构总览

### 分层架构图

```mermaid
flowchart TB
    subgraph Client["客户端"]
        Agent["AI Agent / IDE"]
    end

    subgraph Process["Azure DevOps MCP Server 进程"]
        subgraph Entry["入口层"]
            Index["index.ts<br/>参数解析、认证初始化、启动"]
        end

        subgraph Registration["注册层"]
            Tools["tools.ts<br/>按域注册、注解包装、内容安全包装"]
            Annotations["shared/tool-annotations.ts"]
            Safety["shared/content-safety.ts"]
            Domains["shared/domains.ts"]
        end

        subgraph ToolLayer["工具层"]
            T1["tools/core.ts、work.ts"]
            T2["tools/work-items.ts、repositories.ts"]
            T3["tools/pipelines.ts、test-plans.ts"]
            T4["tools/wiki.ts、search.ts"]
            T5["tools/advanced-security.ts、auth.ts"]
        end

        subgraph Support["支撑模块"]
            Elicit["shared/elicitations.ts"]
            Utils["utils.ts"]
            Logger["logger.ts"]
            UserAgent["useragent.ts"]
        end

        subgraph AuthLayer["认证层"]
            Auth["auth.ts"]
            OAuth["oauth.ts"]
            Tenants["org-tenants.ts"]
        end
    end

    subgraph External["外部服务"]
        ADO["Azure DevOps REST API"]
        IdP["Microsoft 身份平台"]
        CLI["Azure CLI"]
    end

    Agent <== stdio ==> Index
    Index --> Tools
    Index --> Auth
    Tools --> Annotations
    Tools --> Safety
    Tools --> Domains
    Tools --> T1
    Tools --> T2
    Tools --> T3
    Tools --> T4
    Tools --> T5
    T1 --> Support
    T2 --> Support
    T3 --> Support
    T4 --> Support
    T5 --> Support
    Support --> Auth
    Auth --> OAuth
    Auth --> CLI
    Auth --> Tenants
    OAuth --> IdP
    Tenants --> ADO
    T1 --> ADO
    T2 --> ADO
    T3 --> ADO
    T4 --> ADO
    T5 --> ADO
```

### 各层职责

| 层       | 模块                                                | 职责                                                                                        |
| -------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 入口层   | `src/index.ts`                                      | 解析命令行参数，解析租户，创建认证器，创建 `WebApi` 连接提供者，注册工具，连接 `stdio` 传输 |
| 注册层   | `src/tools.ts`、`src/shared/`                       | 按启用的工具域注册工具，为每个工具附加注解，为响应统一加上内容安全包装                      |
| 工具层   | `src/tools/`                                        | 定义工具的入参 Schema 与回调，调用 Azure DevOps API，整理返回结果                           |
| 支撑模块 | `src/utils.ts`、`src/logger.ts` 等                  | 枚举转换、API 版本常量、日志、User-Agent、用户输入征集                                      |
| 认证层   | `src/auth.ts`、`src/oauth.ts`、`src/org-tenants.ts` | 获取访问令牌，限制 PAT 的发送范围，解析组织所属租户                                         |

## 启动流程

```mermaid
sequenceDiagram
    participant P as 进程
    participant Y as yargs
    participant T as org-tenants
    participant A as auth.ts
    participant O as McpServer
    participant R as tools.ts
    participant S as StdioServerTransport

    P->>Y: 解析命令行参数
    Y-->>P: organization、domains、authentication、tenant
    P->>P: DomainsManager 计算启用的工具域
    P->>T: 未指定 tenant 时查询组织租户
    T-->>P: tenantId 或 undefined
    P->>A: createAuthenticator(认证方式, tenantId)
    A-->>P: 令牌获取函数
    alt 认证方式为 pat
        P->>P: 安装 fetch 拦截器
    end
    P->>O: 创建 McpServer
    P->>R: configureAllTools(...)
    R->>O: 注册已启用域的全部工具
    P->>S: server.connect(transport)
    S-->>P: 等待客户端消息
```

启动阶段的几个要点：

- 租户解析只在未提供 `-t` 时执行，结果可能来自缓存。
- `pat` 模式会在启动时读取一次令牌并安装全局 `fetch` 拦截器。
- 工具注册是同步完成的，所有域的注册在 `configureAllTools` 中一次完成。
- 提示词（prompts）功能在入口文件中被注释掉，当前不启用。

## 组件说明

### 入口与参数解析（`src/index.ts`）

- 使用 `yargs` 解析参数，组织名为必填的位置参数。
- 默认认证方式取决于是否运行在 GitHub Codespace 中。
- 组织 URL 固定拼接为 `https://dev.azure.com/{organization}`。
- `WebApi` 连接通过提供者函数按需创建，并带上产品名、版本和 User-Agent。

### 认证（`src/auth.ts`、`src/oauth.ts`）

`createAuthenticator` 根据认证方式返回一个获取令牌的函数：

| 认证方式       | 实现                                                                     |
| -------------- | ------------------------------------------------------------------------ |
| `pat`          | 读取 `PERSONAL_ACCESS_TOKEN`，直接作为 Basic 认证凭据                    |
| `envvar`       | 读取 `ADO_MCP_AUTH_TOKEN`                                                |
| `azcli`、`env` | 使用 `DefaultAzureCredential`；提供租户时在前面串上 `AzureCliCredential` |
| `interactive`  | 使用 `OAuthAuthenticator`                                                |

`OAuthAuthenticator` 基于 `@azure/msal-node` 的 `PublicClientApplication`：

1. 优先尝试使用原生代理（`@azure/msal-node-extensions`），初始化失败时退回到不使用代理。
2. 已缓存账号时先尝试静默获取令牌。
3. 静默获取失败时打开浏览器进行交互式登录。
4. 使用代理获取失败时，重新初始化为不使用代理并再试一次。

请求的权限范围为 Azure DevOps 的 `499b84ac-1321-427f-aa17-267ca6975798/.default`。

### PAT 请求拦截（`src/auth.ts` 中的 `installPatFetchInterceptor`）

`pat` 模式下，`azure-devops-node-api` 会以 Bearer 方式发送令牌，而 PAT 需要 Basic 认证。该拦截器替换全局 `fetch`：

- 只处理 `Authorization` 头等于本服务所发 Bearer 值的请求，其他请求原样放行。
- 目标主机不在允许列表内，或协议不是 HTTPS 时，直接拒绝请求。
- 允许的主机：`dev.azure.com`、`vssps.dev.azure.com`、`almsearch.dev.azure.com`，以及所有 `*.visualstudio.com`。

### 组织租户解析（`src/org-tenants.ts`）

通过向 `https://vssps.dev.azure.com/{org}` 发送 `HEAD` 请求，从响应头 `x-vss-resourcetenant` 读取租户 ID，并把结果缓存到 `~/.ado_orgs.cache`，有效期 7 天。获取失败时回退到已过期的缓存条目。详细流程见 `data-models.md`。

### 工具注册（`src/tools.ts`）

`configureAllTools` 把注册过程套了三层包装，均通过临时替换 `McpServer` 上的方法实现，注册完成后恢复原方法：

```mermaid
flowchart LR
    A[configureAllTools] --> B[configureToolsWithAnnotations<br/>缺少注解时抛出错误]
    B --> C{工具域是否启用}
    C -- 是 --> D[configureToolsWithContentSafety<br/>包装工具回调的返回值]
    D --> E[域的 configure 函数<br/>调用 server.tool 注册工具]
    E --> F[Proxy 拦截 server.tool<br/>在参数末尾前插入注解]
```

| 包装                              | 作用                     | 实现方式                                                                                                 |
| --------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `configureToolsWithAnnotations`   | 每个工具必须带有注解     | 用 `Proxy` 拦截 `server.tool`，查到注解后插入到回调之前；查不到则抛出 `Missing MCP annotations for tool` |
| `configureToolsWithContentSafety` | 工具响应标记为不可信内容 | 用 `Proxy` 包装注册方法，把回调替换为"先执行原回调，再调用 `wrapExternalToolResponse`"的函数             |
| `configureIfDomainEnabled`        | 只注册启用的域           | 检查 `enabledDomains` 集合                                                                               |

因为工具注册是同步的，这些替换在 `configureAllTools` 返回前全部恢复，不影响后续运行。

### 工具域（`src/tools/`）

每个域文件导出一个 `configure<域名>Tools` 函数，接收以下提供者：

| 参数                 | 类型                    | 用途                                            |
| -------------------- | ----------------------- | ----------------------------------------------- |
| `tokenProvider`      | `() => Promise<string>` | 获取访问令牌，供直接调用 REST API 的工具使用    |
| `connectionProvider` | `() => Promise<WebApi>` | 获取 `WebApi` 连接，进而取得各个 API 客户端     |
| `userAgentProvider`  | `() => string`          | 获取 User-Agent，供直接发起 HTTP 请求的工具使用 |

提供者由入口注入，测试中可以传入 mock 实现，这是本仓库可测试性的基础。

### 共享模块（`src/shared/`）

| 模块                  | 职责                                                |
| --------------------- | --------------------------------------------------- |
| `domains.ts`          | `Domain` 枚举与 `DomainsManager`，解析 `-d` 参数    |
| `tool-annotations.ts` | 三类注解常量与全部工具的注解登记表                  |
| `content-safety.ts`   | Spotlighting 包装：为响应文本加上带随机值的分隔符   |
| `tool-schemas.ts`     | 共享的 `dateInputSchema`                            |
| `tool-validation.ts`  | 工具名与参数名的校验及名称提取                      |
| `elicitations.ts`     | `elicitProject`、`elicitTeam`，向用户征集项目或团队 |

### 内容安全（`src/shared/content-safety.ts`）

Azure DevOps 中返回的内容可能包含恶意文本。服务采用 Spotlighting 方式处理：

- 每段文本被包在带有 128 位随机值的开始和结束标记之间，标记中注明内容不可信。
- 随机值使外部内容无法伪造结束标记。
- 包装保留 `isError` 与 `_meta` 等元数据。
- 通过内部 `Symbol` 标记已包装的响应，避免重复包装。

### 日志（`src/logger.ts`）

基于 `winston`，输出 JSON 格式日志到 `stderr`。设置 `LOG_LEVEL` 时同时调整 `@azure/logger` 的级别，使 Azure SDK 的日志与服务日志级别保持一致。

## 设计决策

### 薄封装层

服务只做参数转换和 API 调用，不在服务端做推理、规划或多步编排。这使工具行为可预测，也让 Agent 可以根据上下文自由组合工具。

### 按工具域组织与按需加载

工具按 Azure DevOps 的功能领域划分为 9 个域。工具数量较多，部分客户端对工具数量有限制，`-d` 参数允许只加载需要的域。

### 用 `action` 合并工具

多数工具通过 `action` 参数承载多个相关操作，例如 `repo_file` 同时支持读取文件内容和列出目录。这样可以在不增加工具数量的前提下覆盖更多操作。代价是单个工具的入参 Schema 较宽，需要靠描述中的"Required for"和"Used for"说明各操作的参数要求。

### 注册时强制注解

注解通过 `Proxy` 在注册时强制检查，遗漏注解的工具会导致服务启动失败，而不是带病运行。

### 响应统一包装

内容安全包装放在注册层统一完成，工具实现无需关心，新增工具自动获得保护。

### 提供者注入

工具不直接创建连接或读取令牌，而是通过注入的提供者函数获取。测试因此可以完全脱离 Azure DevOps 运行。

### 用户输入征集

未提供 `project` 或 `team` 时，服务通过 MCP 的 elicitation 向用户征集，而不是报错。设置默认项目或团队的环境变量后可以跳过征集，适合无人值守场景。

### 响应裁剪

部分工具在返回前裁剪 API 对象，只保留 Agent 需要的字段，以减少返回给模型的内容量。

## 安全架构

### 认证与请求流程

```mermaid
sequenceDiagram
    participant C as MCP 客户端
    participant S as MCP Server
    participant Au as 认证器
    participant I as Microsoft 身份平台
    participant F as fetch 拦截器
    participant A as Azure DevOps

    C->>S: tools/call
    S->>Au: 获取令牌
    alt interactive
        Au->>I: 静默或交互式获取令牌
        I-->>Au: 访问令牌
    else azcli 或 env
        Au->>Au: 通过 Azure 凭据链获取令牌
    else pat 或 envvar
        Au->>Au: 读取环境变量
    end
    Au-->>S: 访问令牌
    S->>F: 发起 REST 请求
    alt pat 模式且目标主机不受信任
        F-->>S: 拒绝请求
    else pat 模式且目标主机受信任
        F->>A: 以 Basic 认证发送请求
    else 其他模式
        F->>A: 以 Bearer 认证发送请求
    end
    A-->>S: 响应
    S->>S: 标记为不可信内容
    S-->>C: 响应
```

### 安全要点

| 风险                             | 应对措施                                            | 位置                                           |
| -------------------------------- | --------------------------------------------------- | ---------------------------------------------- |
| 令牌被发送到非 Azure DevOps 主机 | `fetch` 拦截器限制 PAT 的目标主机，并要求 HTTPS     | `src/auth.ts`                                  |
| 外部内容中夹带指令               | 响应统一做 Spotlighting 包装                        | `src/shared/content-safety.ts`、`src/tools.ts` |
| Agent 误用写操作                 | 每个工具必须声明只读、新增或修改注解                | `src/shared/tool-annotations.ts`               |
| 日志泄露令牌                     | 日志只记录操作事实，不记录令牌内容                  | `src/auth.ts`、`src/oauth.ts`                  |
| 日志破坏协议                     | 日志只输出到 `stderr`                               | `src/logger.ts`                                |
| 工作项并发覆盖                   | `wit_work_item_write` 支持 `test /rev` 乐观并发控制 | `src/tools/work-items.ts`                      |

授权由 Azure DevOps 服务端负责：服务使用当前用户的令牌，用户无权访问的资源无法通过工具访问。

## 测试策略

| 测试类型       | 位置                            | 方式                                                                                     |
| -------------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| 工具单元测试   | `test/src/tools/*.test.ts`      | 用手写的 mock 对象代替 `McpServer`，用 mock 的 `WebApi` 连接代替真实 API                 |
| 协议级测试     | `test/src/tool-schemas.test.ts` | 通过 `InMemoryTransport` 连接真实的 `McpServer`，验证工具发现与调用，不访问 Azure DevOps |
| 共享模块测试   | `test/src/*.test.ts`            | 覆盖域解析、内容安全、注解、校验、日志、认证等                                           |
| 共享 mock 数据 | `test/mocks/`                   | 管道与工作项的样例数据                                                                   |

覆盖率阈值为分支、函数、行、语句各 40%。

## 扩展点

| 需求            | 改动位置                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------- |
| 新增工具        | 对应域的 `src/tools/<域>.ts`，并在 `src/shared/tool-annotations.ts` 登记注解             |
| 新增工具域      | `src/shared/domains.ts` 的 `Domain` 枚举、`src/tools/` 下的新文件、`src/tools.ts` 的注册 |
| 新增认证方式    | `src/auth.ts` 的 `createAuthenticator` 与 `src/index.ts` 的参数选项                      |
| 新增共享 Schema | `src/shared/tool-schemas.ts`                                                             |
| 新增命令行参数  | `src/index.ts`                                                                           |
| 新增响应裁剪    | 对应域文件中的 `trim*` 函数                                                              |

## 已知限制与现状说明

- **提示词功能未启用**：`src/prompts.ts` 定义了一个提示词，但入口文件中的调用被注释。
- **远程服务器优先**：`README.md` 说明官方推荐使用远程 MCP Server，本地服务器仍受支持，新功能开发以远程服务器为主。`docs/TOOLSET.md` 也注明多个域的工具结构正在向远程服务器对齐。
- **路径别名未使用**：`tsconfig.json` 定义了 `@modules/*` 等别名，代码中全部使用相对路径导入。
- **直接调用 REST API 的工具**：部分工具（如搜索、管道写入、Wiki 写入）不经过 `azure-devops-node-api`，而是用 `fetch` 直接调用 REST API，并自行拼接 API 版本。
- **`server.json` 信息滞后**：其中的包标识与版本和 `package.json` 不一致，以 `package.json` 为准。

---

_本上下文文件由 Context Builder 工具集维护。架构发生重要变化时，使用 `/asdm-context-update` 进行更新。_
