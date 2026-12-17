# 数据模型

## 概述

本文档描述本工作区的数据模型及其关系。本服务不使用数据库，也不在内存中维护业务实体。数据模型分为四层：

1. **运行配置模型**：命令行参数与环境变量，决定组织、工具域和认证方式。
2. **工具入参模型**：用 Zod 4 定义的 Schema，是工具入参的唯一事实来源。
3. **Azure DevOps API 类型**：直接使用 `azure-devops-node-api` 提供的接口类型，不在仓库内重复定义。
4. **工具响应模型**：MCP 的 `CallToolResult`，内容为 JSON 序列化后的文本，返回前经过内容安全包装。

唯一的持久化数据是用户主目录下的组织租户缓存文件 `~/.ado_orgs.cache`。

## 数据模型总览

```mermaid
classDiagram
    class Domain {
        <<enumeration>>
        CORE
        WORK
        WORK_ITEMS
        REPOSITORIES
        PIPELINES
        TEST_PLANS
        WIKI
        SEARCH
        ADVANCED_SECURITY
    }

    class DomainsManager {
        -enabledDomains : Set~string~
        +isDomainEnabled(domain) boolean
        +getEnabledDomains() Set~string~
        +parseDomainsInput(input) string[]
    }

    class ValidationResult {
        +isValid : boolean
        +error : string
        +reason : string
    }

    class ElicitResult {
        <<union>>
        resolved : string
        response : CallToolResult
    }

    class OrgTenantCacheEntry {
        +tenantId : string
        +refreshedOn : number
    }

    class ToolAnnotations {
        +readOnlyHint : boolean
        +destructiveHint : boolean
        +idempotentHint : boolean
        +openWorldHint : boolean
    }

    class PipelinesWriteArgs {
        +action : run_pipeline | create_pipeline | rename_pipeline | update_build_stage
        +project : string
        +pipelineId : number
        +name : string
        +buildId : number
    }

    Domain ..> DomainsManager : 解析并启用
    DomainsManager ..> ValidationResult : 校验结果
    ElicitResult ..> Domain : 工具内解析 project/team
    OrgTenantCacheEntry ..> OrgTenantCache : Record~string, Entry~
    ToolAnnotations ..> Domain : 按工具名登记注解
    PipelinesWriteArgs ..> Domain : pipelines 域入参
```

## 运行配置模型

### 命令行参数

由 `src/index.ts` 通过 `yargs` 解析，脚本名为 `mcp-server-azuredevops`。

| 参数             | 别名 | 类型     | 必填 | 默认值   | 说明                                        |
| ---------------- | ---- | -------- | ---- | -------- | ------------------------------------------- |
| `organization`   | 无   | string   | 是   | 无       | Azure DevOps 组织名                         |
| `domains`        | `-d` | string[] | 否   | `all`    | 启用的工具域                                |
| `authentication` | `-a` | 枚举     | 否   | 见下文   | 认证方式                                    |
| `tenant`         | `-t` | string   | 否   | 自动探测 | 租户 ID，仅对 `interactive` 和 `azcli` 生效 |

`authentication` 的取值：`interactive`、`azcli`、`env`、`envvar`、`pat`。默认值在 GitHub Codespace 环境（`CODESPACES=true` 且 `CODESPACE_NAME` 非空）下为 `azcli`，其他环境为 `interactive`。

### 环境变量

| 变量                           | 类型   | 使用位置                     | 说明                                                        |
| ------------------------------ | ------ | ---------------------------- | ----------------------------------------------------------- |
| `PERSONAL_ACCESS_TOKEN`        | string | `src/auth.ts`                | `-a pat` 模式下的 Base64 编码 PAT                           |
| `ADO_MCP_AUTH_TOKEN`           | string | `src/auth.ts`                | `-a envvar` 模式下的令牌                                    |
| `LOG_LEVEL`                    | 枚举   | `src/logger.ts`              | `verbose`、`debug`、`info`、`warning`、`error`，默认 `info` |
| `ado_mcp_project`              | string | `src/shared/elicitations.ts` | 默认项目名                                                  |
| `ado_mcp_team`                 | string | `src/shared/elicitations.ts` | 默认团队名                                                  |
| `AZURE_TOKEN_CREDENTIALS`      | string | `src/auth.ts`                | `azcli` 模式下由服务写入 `dev`                              |
| `CODESPACES`、`CODESPACE_NAME` | string | `src/index.ts`               | 用于判断是否运行在 Codespace 中                             |

### 工具域

定义在 `src/shared/domains.ts`。

```ts
export enum Domain {
  ADVANCED_SECURITY = "advanced-security",
  PIPELINES = "pipelines",
  CORE = "core",
  REPOSITORIES = "repositories",
  SEARCH = "search",
  TEST_PLANS = "test-plans",
  WIKI = "wiki",
  WORK = "work",
  WORK_ITEMS = "work-items",
}
```

`DomainsManager` 负责把 `-d` 参数解析为已启用域的集合：

- 输入可以是 `all`、单个域名、域名数组或逗号分隔的字符串。
- 域名会先转为小写再匹配。
- 未提供或为空时启用全部域。
- 出现无效域名时记录错误日志并忽略该域名。
- 所有域名都无效时回退为启用全部域。

## 工具入参模型

### 组织方式

工具入参统一用 Zod 4 定义，内联在各工具的 `server.tool(...)` 调用中。只有 `pipelines_write` 工具的入参提取到了 `src/tools/pipelines.dto.ts`，原因是该工具把四个写操作合并为一个，需要按操作分别校验。

### 通用字段

多个工具共用的入参字段：

| 字段      | Schema                  | 说明                                             |
| --------- | ----------------------- | ------------------------------------------------ |
| `project` | `z.string().optional()` | 项目名或 ID；未提供时通过 elicitation 向用户询问 |
| `team`    | `z.string().optional()` | 团队名或 ID；未提供时通过 elicitation 向用户询问 |
| `action`  | `z.enum([...])`         | 一个工具承载多个操作时，用于指定操作             |
| `top`     | `z.coerce.number()`     | 返回数量上限，通常带默认值                       |
| `skip`    | `z.coerce.number()`     | 分页偏移量                                       |
| 日期参数  | `dateInputSchema`       | 定义在 `src/shared/tool-schemas.ts`              |

`dateInputSchema` 的定义：

```ts
export const dateInputSchema = z.unknown().meta({ type: "string", format: "date-time" }).pipe(z.coerce.date());
```

它对外声明为 `date-time` 字符串，运行时再转换为 `Date` 对象。

### `pipelines_write` 入参模型

定义在 `src/tools/pipelines.dto.ts`。每个操作的入参先声明为 Zod 的原始形状（shape），再组合成工具的完整入参，类型通过 `z.infer` 推导，不手写接口。

```mermaid
classDiagram
    class pipelinesWriteShape {
        +action : enum
    }
    class runPipelineShape {
        +pipelineId : number
        +pipelineVersion : number
        +previewRun : boolean
        +resources : Resources
        +stagesToSkip : string[]
        +templateParameters : Record
        +variables : Record~string, Variable~
        +yamlOverride : string
    }
    class createPipelineShape {
        +name : string
        +folder : string
        +yamlPath : string
        +repositoryType : enum
        +repositoryName : string
        +repositoryId : string
        +repositoryConnectionId : string
    }
    class renamePipelineShape {
        +pipelineId : number
        +name : string
    }
    class updateBuildStageShape {
        +buildId : number
        +stageName : string
        +status : enum
        +forceRetryAllJobs : boolean
    }
    class Resources {
        +builds : Record
        +containers : Record
        +packages : Record
        +pipelines : Record
        +repositories : Record
    }
    class Variable {
        +value : string
        +isSecret : boolean
    }

    pipelinesWriteShape <|-- runPipelineShape : 合并
    pipelinesWriteShape <|-- createPipelineShape : 合并
    pipelinesWriteShape <|-- renamePipelineShape : 合并
    pipelinesWriteShape <|-- updateBuildStageShape : 合并
    runPipelineShape *-- Resources
    runPipelineShape *-- Variable
```

除 `action` 和 `project` 外，其余字段均为可选，由 `action` 决定哪些字段必填：

| `action`             | 必填字段                             |
| -------------------- | ------------------------------------ |
| `run_pipeline`       | `pipelineId`                         |
| `create_pipeline`    | `name`、`yamlPath`、`repositoryType` |
| `rename_pipeline`    | `pipelineId`、`name`                 |
| `update_build_stage` | `buildId`、`stageName`、`status`     |

导出的类型：`RunPipelineArgs`、`CreatePipelineArgs`、`RenamePipelineArgs`、`UpdateBuildStageArgs`、`PipelinesWriteArgs`。

### `wit_work_item_write` 入参模型

定义在 `src/tools/work-items.ts`，`action` 的取值为 `create`、`update`、`update_batch`、`add_child`。

| 字段           | 类型                                 | 适用操作              | 说明                 |
| -------------- | ------------------------------------ | --------------------- | -------------------- |
| `id`           | number                               | `update`              | 要更新的工作项 ID    |
| `workItemType` | string                               | `create`、`add_child` | 工作项类型           |
| `fields`       | `{ name, value, format? }[]`         | `create`              | 要设置的字段         |
| `updates`      | JSON Patch 操作数组                  | `update`              | 字段与关系的补丁操作 |
| `batchUpdates` | `{ op, id, path, value, format? }[]` | `update_batch`        | 批量更新             |

`updates` 中单个操作的模型：

| 字段    | 取值                               | 说明                                          |
| ------- | ---------------------------------- | --------------------------------------------- |
| `op`    | `add`、`replace`、`remove`、`test` | 操作类型，输入会先转小写，默认 `add`          |
| `path`  | string                             | 操作路径，如 `/fields/System.Title` 或 `/rev` |
| `value` | JSON 值                            | `add`、`replace`、`test` 必填，`remove` 省略  |

`value` 使用递归的 `jsonPatchValueSchema` 定义（通过 `z.lazy` 实现），允许字符串、有限数字、布尔值、`null`、数组和对象。

`test` 操作配合 `/rev` 路径实现乐观并发控制：在工作项当前修订号与 `value` 不一致时，Azure DevOps 会拒绝整次更新。

### 其他带 `action` 的工具

`action` 是本仓库组织工具的通用方式，多数读写工具都带该参数，用一个工具承载多个操作，入参按操作区分必填项。各域文件中带 `action` 的工具数量：

| 实现文件                    | 带 `action` 的工具数 | `action` 取值示例                                                                             |
| --------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| `src/tools/repositories.ts` | 8                    | 见 `docs/TOOLSET.md`                                                                          |
| `src/tools/work-items.ts`   | 6                    | `wit_work_item_write`：`create`、`update`、`update_batch`、`add_child`                        |
| `src/tools/pipelines.ts`    | 5                    | `pipelines_write`：`run_pipeline`、`create_pipeline`、`rename_pipeline`、`update_build_stage` |
| `src/tools/test-plans.ts`   | 4                    | 见 `docs/TOOLSET.md`                                                                          |
| `src/tools/work.ts`         | 3                    | 见 `docs/TOOLSET.md`                                                                          |
| `src/tools/wiki.ts`         | 1                    | `wiki`：`list_wikis`、`get_wiki`、`list_pages`、`get_page`、`get_page_content`                |

`core`、`search`、`advanced-security` 域的工具没有 `action` 参数，每个工具只做一件事。各工具的完整参数见 `docs/TOOLSET.md`。

## 校验规则

### 工具名与参数名

定义在 `src/shared/tool-validation.ts`，结果类型为 `ValidationResult`。

```ts
export interface ValidationResult {
  isValid: boolean;
  error?: string;
  reason?: string;
}
```

| 规则           | 说明                           |
| -------------- | ------------------------------ |
| 匹配模式       | `^[a-zA-Z0-9_.-]{1,64}$`       |
| 长度           | 1 到 64 个字符                 |
| 允许的字符     | 字母、数字、下划线、点、连字符 |
| 参数名长度警告 | 超过 32 个字符时给出警告       |

### 入参校验

- 入参由 MCP SDK 根据 Zod Schema 自动校验，工具回调收到的参数已经过转换（如 `z.coerce.number()`）。
- `.default()` 与 `.prefault()` 为未提供的参数补充默认值。
- 枚举值通过 `z.enum` 限定；来源于 `azure-devops-node-api` 的枚举使用 `getEnumKeys(枚举)` 生成选项列表。
- 运行时的业务校验（如未知的拉取请求状态）直接抛出 `Error`，由工具回调的 `catch` 转换为错误响应。

## Azure DevOps API 类型

仓库不为 Azure DevOps 实体自定义模型，直接从 `azure-devops-node-api` 导入接口类型和枚举：

| 用途                 | 导入的模块                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------- |
| 项目、团队           | `interfaces/CoreInterfaces.js`（`ProjectInfo`、`WebApiTagDefinition`）                   |
| 身份                 | `interfaces/IdentitiesInterfaces.js`（`IdentityBase`）                                   |
| 仓库、拉取请求、文件 | `interfaces/GitInterfaces.js`（`GitRepository`、`GitPullRequest`、`GitItem`、`Comment`） |
| 构建                 | `interfaces/BuildInterfaces.js`（`BuildQueryOrder`、`StageUpdateType`）                  |
| 管道                 | `interfaces/PipelinesInterfaces.js`（`RepositoryType`、`ConfigurationType`）             |
| 安全告警             | `interfaces/AlertInterfaces.js`（`AlertType`、`Severity`、`State` 等）                   |
| 测试                 | `TestPlanApi`、`TestResultsApi`、`TestApi`（`ITestPlanApi` 等接口）                      |
| 工作项               | `WorkItemTrackingApi`（`IWorkItemTrackingApi`）                                          |

API 调用通过 `WebApi` 连接对象的 `getXxxApi()` 方法取得对应客户端，API 版本常量定义在 `src/utils.ts`：

| 常量                         | 值              | 用途           |
| ---------------------------- | --------------- | -------------- |
| `apiVersion`                 | `7.2-preview.1` | 通用 REST 调用 |
| `batchApiVersion`            | `5.0`           | 批量请求       |
| `markdownCommentsApiVersion` | `7.2-preview.4` | Markdown 评论  |

### 响应裁剪

部分工具在返回前对 API 对象做裁剪，只保留 Agent 需要的字段，相关函数以 `trim` 开头：

| 函数                          | 位置                        | 输出字段                                 |
| ----------------------------- | --------------------------- | ---------------------------------------- |
| `trimPullRequest`             | `src/tools/repositories.ts` | 拉取请求的精简字段，可选包含描述         |
| `trimOrganizationPullRequest` | `src/tools/repositories.ts` | 组织级拉取请求的精简字段                 |
| `trimPullRequestThread`       | `src/tools/repositories.ts` | `id`、发布与更新时间、状态、评论、上下文 |
| `trimComment`                 | `src/tools/repositories.ts` | `id`、作者显示名与唯一名、内容、时间字段 |

裁剪函数的返回类型由 TypeScript 自动推导，没有单独的接口定义。

## 内部类型

### 用户输入征集结果

定义在 `src/shared/elicitations.ts`。

```ts
interface ElicitResolved {
  resolved: string;
}

interface ElicitResponse {
  response: { content: { type: "text"; text: string }[]; isError?: boolean };
}

export type ElicitResult = ElicitResolved | ElicitResponse;
```

`elicitProject` 与 `elicitTeam` 返回该联合类型。调用方通过 `"response" in result` 判断是否取得了有效值。

`elicitProject` 的解析顺序：

```mermaid
flowchart TD
    A[调用 elicitProject] --> B{设置了<br/>ado_mcp_project}
    B -- 是 --> C[返回 resolved 为默认项目]
    B -- 否 --> D[调用 getProjects 获取项目列表]
    D --> E{列表为空}
    E -- 是 --> F[返回 response，isError 为 true]
    E -- 否 --> G[通过 elicitInput 请求用户选择]
    G --> H{用户接受且选择了项目}
    H -- 否 --> I[返回 response，内容为已取消]
    H -- 是 --> J[返回 resolved 为所选项目]
```

### 搜索结果类型

定义在 `src/tools/search.ts`，用于描述 Azure DevOps 搜索 API 返回的松散结构，均带有 `[key: string]: unknown` 索引签名：

- `SearchResult`：代码搜索结果，包含 `project`、`repository`、`path`、`versions`
- `WikiSearchResult`：Wiki 搜索结果，包含 `path`、`pagePath`、`wiki`
- `WikiSearchResponse`：包含 `results` 数组
- `CombinedResult`：`{ gitItem: GitItem } | { error: string }`，用于区分成功与失败的单项结果

### 其他内部类型

| 类型                                    | 位置                           | 说明                                              |
| --------------------------------------- | ------------------------------ | ------------------------------------------------- |
| `IdentitiesResponse`                    | `src/tools/auth.ts`            | 身份搜索接口的响应，包含 `value: IdentityBase[]`  |
| `JsonPatchValue`                        | `src/tools/work-items.ts`      | JSON Patch 操作值的递归类型                       |
| `OrgTenantCacheEntry`、`OrgTenantCache` | `src/org-tenants.ts`           | 组织租户缓存                                      |
| `McpClientInfo`                         | `src/useragent.ts`             | MCP 客户端的名称与版本                            |
| `SpotlightedResponse`                   | `src/shared/content-safety.ts` | 带有内部标记、表示已包装的响应                    |
| `ToolAnnotations`                       | `@modelcontextprotocol/sdk`    | 工具注解，登记在 `src/shared/tool-annotations.ts` |

## 工具响应模型

工具回调返回 MCP 的 `CallToolResult`：

| 字段      | 类型            | 说明                                      |
| --------- | --------------- | ----------------------------------------- |
| `content` | 内容块数组      | 文本块为 `{ type: "text", text: string }` |
| `isError` | boolean（可选） | 出错时为 `true`                           |

约定：

- 成功时返回 `{ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] }`。
- 失败时返回 `{ content: [{ type: "text", text: "Error <动作>: <原因>" }], isError: true }`。
- 响应返回给客户端前，`src/tools.ts` 会用 `wrapExternalToolResponse` 把文本内容标记为不可信内容，并保留 `isError` 与 `_meta`。

## 数据流

### 工具调用

```mermaid
sequenceDiagram
    participant C as MCP 客户端
    participant S as McpServer
    participant T as 工具回调
    participant E as elicitations
    participant W as WebApi
    participant A as Azure DevOps

    C->>S: tools/call（JSON 参数）
    S->>S: 按 Zod Schema 校验并转换参数
    S->>T: 传入类型安全的参数
    alt 未提供 project 或 team
        T->>E: elicitProject / elicitTeam
        E-->>T: ElicitResult
    end
    T->>W: getXxxApi().方法(...)
    W->>A: REST 请求
    A-->>W: API 类型对象
    W-->>T: API 类型对象
    T->>T: 裁剪并序列化为 JSON
    T-->>S: CallToolResult
    S->>S: wrapExternalToolResponse
    S-->>C: CallToolResult
```

### 组织租户解析

定义在 `src/org-tenants.ts`。进程启动时若未指定 `-t`，会按以下流程解析组织所属租户：

1. 读取 `~/.ado_orgs.cache`，文件不存在或内容无效时视为空缓存。
2. 缓存中有该组织且未过期（有效期 7 天）时，直接返回缓存的租户 ID。
3. 否则向 `https://vssps.dev.azure.com/{org}` 发送 `HEAD` 请求，从响应头 `x-vss-resourcetenant` 读取租户 ID。
4. 读取成功后写入缓存；缓存写入失败只记录错误日志，不影响流程。
5. 读取失败时，若有已过期的缓存条目则返回该条目，否则返回 `undefined` 并记录错误日志。

缓存文件格式：

```json
{
  "contoso": {
    "tenantId": "00000000-0000-0000-0000-000000000000",
    "refreshedOn": 1797000000000
  }
}
```

## 示例数据

### 工具入参

`pipelines_write`，`run_pipeline` 操作：

```json
{
  "action": "run_pipeline",
  "project": "Contoso",
  "pipelineId": 12,
  "variables": {
    "configuration": { "value": "release", "isSecret": false }
  },
  "stagesToSkip": ["Deploy"]
}
```

`wit_work_item_write`，带乐观并发控制的 `update` 操作：

```json
{
  "action": "update",
  "project": "Contoso",
  "id": 42,
  "updates": [
    { "op": "test", "path": "/rev", "value": 3 },
    { "op": "replace", "path": "/fields/System.Title", "value": "New title" }
  ]
}
```

### 工具响应

成功响应（内容安全包装之前的形式）：

```json
{
  "content": [
    {
      "type": "text",
      "text": "[\n  {\n    \"id\": \"...\",\n    \"name\": \"Contoso\",\n    \"url\": \"https://dev.azure.com/contoso\"\n  }\n]"
    }
  ]
}
```

错误响应：

```json
{
  "content": [{ "type": "text", "text": "Error fetching project teams: Project not found" }],
  "isError": true
}
```

### 测试 mock 数据

`test/mocks/` 下提供共享的 mock 数据：

| 文件                       | 导出内容                                                                                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/mocks/pipelines.ts`  | `mockBuildDefinitions`、`mockBuilds`、`mockBuildLogs`、`mockBuildLogContent`、`mockBuildChanges`、`mockBuildReport`、`mockUpdateBuildStageResponse`、`mockArtifact`、`mockMultipleArtifacts`                                                 |
| `test/mocks/work-items.ts` | `_mockWorkItems`、`_mockBacklogs`、`_mockWorkItem`、`_mockWorkItemComment`、`_mockWorkItemComments`、`_mockWorkItemsForIteration`、`_mockWorkItemType`、`_mockQuery`、`_mockQueryResults`、`_mockWorkItemRevisions`、`_mockWiqlQueryResults` |

## 数据安全

- 令牌只保存在内存中，不写入日志；`-a pat` 模式下通过全局 `fetch` 拦截器限制令牌只能发送到受信任的 Azure DevOps 主机。
- 组织租户缓存 `~/.ado_orgs.cache` 只包含组织名、租户 ID 和刷新时间，不包含凭据。
- 工具返回的 Azure DevOps 内容一律视为不可信内容，返回前加上随机分隔符包装。
- 仓库不存储任何业务数据，所有业务数据都在 Azure DevOps 服务端。

## 数据变更规则

本仓库没有数据库迁移。以下数据结构发生变化时，需要同步处理：

| 变更               | 需要同步的内容                                                        |
| ------------------ | --------------------------------------------------------------------- |
| 新增或修改工具入参 | 更新 `docs/TOOLSET.md`，运行 `npm test test/src/tool-schemas.test.ts` |
| 新增工具           | 在 `src/shared/tool-annotations.ts` 登记注解                          |
| 新增工具域         | 更新 `Domain` 枚举与 `src/tools.ts`                                   |
| 新增环境变量       | 更新 `README.md`、`docs/TROUBLESHOOTING.md`                           |
| 修改缓存文件格式   | 更新 `src/org-tenants.ts` 及其测试，并考虑旧缓存的兼容                |

---

_本上下文文件由 Context Builder 工具集维护。数据结构发生变化时，使用 `/asdm-context-update` 进行更新。_
