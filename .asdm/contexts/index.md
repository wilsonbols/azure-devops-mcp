# 工作区上下文索引

## 概述

本文档是 AI 模型理解和使用本工作区的入口与导航。它提供工作区的结构化总览，并指引 AI 模型按任务查找相关上下文。

## 工作区信息

### 基本信息

- **工作区名称**：azure-devops-mcp（npm 包名 `@azure-devops/mcp`）
- **描述**：微软官方的 Azure DevOps MCP Server。它通过 Model Context Protocol（MCP）让 AI Agent 访问 Azure DevOps，对 Azure DevOps REST API 做了一层轻量封装，高层推理交给调用方的 AI Agent 完成。
- **许可证**：MIT
- **当前版本**：`2.11.1`（见 `package.json`）
- **创建日期**：2026-12-17
- **最后更新**：2026-12-17

### 技术栈

- **主要语言**：TypeScript（`strict` 模式，目标 `ES2022`，模块体系 `Node16`，ESM）
- **运行时**：Node.js 20 及以上
- **核心框架与库**：
  - `@modelcontextprotocol/sdk` 1.32.0：MCP 服务端与 `stdio` 传输
  - `zod` 4：工具入参 Schema 定义与校验
  - `azure-devops-node-api`：Azure DevOps REST API 客户端
  - `@azure/identity`、`@azure/msal-node`、`@azure/msal-node-extensions`（可选）：身份认证
  - `yargs`：命令行参数解析
  - `winston`：日志
- **构建工具**：npm、`tsc`、`shx`
- **数据库**：无（本服务不持久化数据，所有数据来自 Azure DevOps REST API）
- **测试框架**：Jest 30 + `ts-jest`（含 `jest-extended`），覆盖率阈值 40%
- **代码质量**：ESLint（`typescript-eslint` + 自定义规则）、Prettier、Husky + lint-staged
- **部署平台**：npm 包发布（本地 `stdio` 运行）；另有官方托管的远程 MCP Server

### 业务上下文

- **业务领域**：开发者工具 / DevOps 集成
- **核心业务流程**：
  1. 解析命令行参数（组织名、工具域、认证方式、租户）
  2. 创建认证器并获取访问令牌
  3. 按启用的工具域向 `McpServer` 注册工具
  4. 通过 `stdio` 与 MCP 客户端通信，工具调用时转发到 Azure DevOps REST API
- **关键业务规则**：
  - 日志只能输出到 `stderr`，绝不能写入 `stdout`（会破坏 `stdio` 协议）
  - 所有工具响应都经过"不可信内容"包装（`src/tools.ts` 中的 `configureToolsWithContentSafety`）
  - PAT 模式下只允许把令牌发送到受信任的 Azure DevOps 主机（`src/auth.ts` 中的 `installPatFetchInterceptor`）
  - 工具名与参数名必须符合 MCP 命名规范（见 `docs/TOOL-NAME-VALIDATION.md`）

## 工作区结构

### 文件树与说明

```text
azure-devops-mcp/
├── .asdm/                          # ASDM 配置与工具集
│   ├── contexts/                   # 上下文文件（本文件所在目录）
│   ├── toolsets/                   # 已安装的工具集（context-builder、qahc-harness-toolset）
│   └── workspace/                  # ASDM 工作区数据
├── .codebuddy/                     # CodeBuddy 命令与技能配置
├── .devcontainer/                  # 开发容器配置
├── .github/                        # Issue/PR 模板、Copilot 指引、CI 工作流
│   └── workflows/                  # build、release、pre-release、codeql 等工作流
├── .husky/                         # Git 钩子（pre-commit 执行 lint-staged）
├── docs/                           # 用户文档
│   ├── TOOLSET.md                  # 本地服务器全部工具清单
│   ├── TOOL-NAME-VALIDATION.md     # 工具命名规范
│   ├── GETTINGSTARTED.md           # 各客户端接入指南
│   ├── EXAMPLES.md / FAQ.md / TROUBLESHOOTING.md
│   └── media/                      # 文档图片
├── eslint-rules/                   # 自定义 ESLint 规则（工具名校验）
├── scripts/
│   └── build-validate-tools.js     # 构建后校验工具名与参数名
├── src/                            # 源代码（约 7,150 行）
│   ├── index.ts                    # 进程入口：参数解析、认证、启动 stdio 服务
│   ├── tools.ts                    # 按工具域统一注册工具，并包装内容安全边界
│   ├── auth.ts                     # 认证器工厂与 PAT 请求拦截器
│   ├── oauth.ts                    # 交互式 OAuth 认证
│   ├── org-tenants.ts              # 查询组织所属租户
│   ├── logger.ts                   # winston 日志（输出到 stderr）
│   ├── useragent.ts                # User-Agent 组装
│   ├── utils.ts                    # 通用工具函数与 API 版本常量
│   ├── prompts.ts                  # 提示词配置（当前未启用）
│   ├── version.ts                  # 构建时生成的版本号
│   ├── shared/                     # 跨工具域共享模块
│   │   ├── domains.ts              # 工具域枚举与解析
│   │   ├── content-safety.ts       # 外部内容安全包装
│   │   ├── tool-annotations.ts     # 工具注解（如 readOnlyHint）
│   │   ├── tool-schemas.ts         # 共享 Schema（dateInputSchema）
│   │   ├── tool-validation.ts      # 工具名/参数名校验
│   │   └── elicitations.ts         # 向用户征集 project/team 输入
│   └── tools/                      # 各工具域的实现
│       ├── core.ts                 # 项目与团队
│       ├── work.ts                 # 迭代与产能
│       ├── work-items.ts           # 工作项、查询、 backlog、附件、评论、链接
│       ├── repositories.ts         # 仓库、PR、分支、文件、提交搜索
│       ├── pipelines.ts (+ pipelines.dto.ts)  # 管道、构建、运行、制品
│       ├── test-plans.ts           # 测试计划、测试套件、测试用例、结果
│       ├── wiki.ts                 # Wiki 与页面
│       ├── search.ts               # 代码/Wiki/工作项搜索
│       ├── advanced-security.ts    # 安全告警
│       └── auth.ts                 # 身份认证相关工具
├── test/                           # 测试代码（与 src/ 结构对应，约 34,000 行）
│   ├── src/                        # 单元测试与协议测试
│   │   └── tools/                  # 各工具域的测试
│   └── mocks/                      # 共享 mock 数据
├── dist/                           # 构建产物（git 忽略）
├── package.json                    # 依赖与脚本
├── tsconfig.json / tsconfig.jest.json
├── jest.config.cjs
├── eslint.config.mjs
├── .prettierrc.json / .editorconfig
├── mcp.json                        # 本地调试用的 MCP 客户端配置
├── server.json                     # MCP 服务器元数据（含远程服务器地址）
├── README.md / CONTRIBUTING.md / SECURITY.md / SUPPORT.md
└── LICENSE.md / CODE_OF_CONDUCT.md
```

### 关键目录说明

- **`src/index.ts`**：进程入口。AI 修改启动流程、命令行参数或认证方式时从这里入手。
- **`src/tools.ts`**：工具注册中枢。新增工具域时需要在此处接入 `configureIfDomainEnabled`。
- **`src/tools/`**：各工具域的实现，是功能开发的主要位置。
- **`src/shared/`**：跨域共享能力（工具域解析、内容安全、注解、Schema、校验、elicitation）。
- **`test/src/`**：测试代码，目录结构与 `src/` 对应，修改源码时需同步维护。
- **`test/mocks/`**：共享的 mock 数据。
- **`docs/`**：用户文档，功能变更后需要同步更新（尤其是 `docs/TOOLSET.md`）。
- **`.github/workflows/`**：CI/CD 流水线定义。
- **`.asdm/contexts/`**：供 AI 模型参考的全部上下文文件。

### 工具域与工具分布

共 9 个工具域、44 个工具。工具名以工具域为前缀注册（例如 `core_list_projects`），各域的实现文件内通过 `*_TOOLS` 常量集中定义工具配置。

| 工具域              | 实现文件                         | 工具数 | 说明                                    |
| ------------------- | -------------------------------- | ------ | --------------------------------------- |
| `core`              | `src/tools/core.ts`              | 3      | 列出项目、列出团队、查询身份 ID         |
| `work`              | `src/tools/work.ts`              | 3      | 迭代与产能（查询/写入）                 |
| `work-items`        | `src/tools/work-items.ts`        | 9      | 工作项、查询、backlog、附件、评论、链接 |
| `repositories`      | `src/tools/repositories.ts`      | 11     | 仓库、PR、分支、文件、提交搜索          |
| `pipelines`         | `src/tools/pipelines.ts`         | 6      | 管道定义、构建、运行、日志、制品        |
| `test-plans`        | `src/tools/test-plans.ts`        | 5      | 测试计划、套件、用例、构建测试结果      |
| `wiki`              | `src/tools/wiki.ts`              | 2      | 读取 Wiki、新增/更新页面                |
| `search`            | `src/tools/search.ts`            | 3      | 搜索代码、Wiki、工作项                  |
| `advanced-security` | `src/tools/advanced-security.ts` | 2      | 安全告警列表与详情                      |

## 架构总览

```mermaid
flowchart LR
    subgraph Client["MCP 客户端"]
        Agent["AI Agent / IDE"]
    end

    subgraph Server["Azure DevOps MCP Server（本仓库）"]
        CLI["index.ts<br/>yargs 参数解析"]
        Auth["auth.ts / oauth.ts<br/>认证器"]
        Reg["tools.ts<br/>按域注册工具 + 内容安全包装"]
        Tools["tools/*.ts<br/>9 个工具域"]
        Shared["shared/<br/>domains、schemas、validation"]
    end

    ADO[("Azure DevOps REST API<br/>dev.azure.com/{org}")]
    IdP["Microsoft 身份平台 / Azure CLI"]

    Agent <|-- stdio --> CLI
    CLI --> Auth
    CLI --> Reg
    Shared --> Reg
    Reg --> Tools
    Tools --> Auth
    Auth --> IdP
    Tools --> ADO
```

请求处理时序：

```mermaid
sequenceDiagram
    participant C as MCP 客户端
    participant S as McpServer
    participant T as 工具实现
    participant A as 认证器
    participant R as Azure DevOps REST API

    C->>S: tools/call（stdio）
    S->>T: 校验 Zod 入参后调用回调
    T->>A: 获取访问令牌
    A-->>T: 令牌
    T->>R: REST API 请求
    R-->>T: 响应
    T-->>S: CallToolResult
    S->>S: wrapExternalToolResponse（标记为不可信内容）
    S-->>C: 结果（stdio）
```

## 开发指南

### 构建与运行

```bash
# 安装依赖（prepare 钩子会自动执行构建并启用 husky）
npm install

# 构建（prebuild 会先生成 src/version.ts，产物输出到 dist/）
npm run build

# 类型检查 + 校验工具名与参数名
npm run validate-tools

# 监听模式编译
npm run watch

# 启动本地服务器（stdio）
npm start -- <organization>
```

本地调试：`npm run inspect` 会启动 MCP Inspector，需要同时在 `mcp.json` 中配置组织名。

### 测试

```bash
# 运行全部测试（默认收集覆盖率，阈值 40%）
npm test

# 运行单个测试文件
npm test test/src/utils.test.ts

# 运行某个工具域的测试
npm test test/src/tools/core.test.ts

# 生成覆盖率报告
npm test -- --coverage
```

`test/src/tool-schemas.test.ts` 是协议级测试：它在不访问 Azure DevOps 的情况下执行真实的 MCP 工具发现与调用，修改 Schema 或升级 Zod / MCP SDK 后必须运行。

### 代码质量

- **Lint**：`npm run eslint`（自动修复用 `npm run eslint-fix`）
- **格式化**：`npm run format`（仅检查用 `npm run format-check`，CI 强制校验）
- **提交前检查**：Husky `pre-commit` 钩子执行 `npx lint-staged`
- **工具命名校验**：`npm run validate-tools` 与 ESLint 自定义规则 `custom/validate-tool-names`

### 编码规范要点

以下为本仓库实际强制的约定，均由 CI 校验：

- 缩进 2 个空格，不使用 Tab
- 使用双引号，语句末尾加分号
- 每行最大长度 200 字符
- `src/` 下的 TypeScript 文件（`src/index.ts` 除外）必须包含 Microsoft 版权头注释，由 `eslint-plugin-header` 强制
- 工具入参 Schema 使用 Zod 4；断言 JSON Schema 时使用 `z.toJSONSchema(schema, { io: "input", target: "draft-7" })`
- 日期参数复用 `src/shared/tool-schemas.ts` 中的 `dateInputSchema`，不要直接使用 `z.coerce.date()`
- 提交 PR 前必须补充或更新对应测试，并同步更新相关文档

## 环境变量与配置

| 变量                      | 用途                                       |
| ------------------------- | ------------------------------------------ |
| `PERSONAL_ACCESS_TOKEN`   | `-a pat` 模式下的 Base64 编码 PAT          |
| `ADO_MCP_AUTH_TOKEN`      | `-a envvar` 模式下的访问令牌               |
| `LOG_LEVEL`               | 日志级别：`error`、`warn`、`info`、`debug` |
| `ado_mcp_project`         | 默认项目名，可减少工具的交互式询问         |
| `ado_mcp_team`            | 默认团队名                                 |
| `AZURE_TOKEN_CREDENTIALS` | `azcli` 模式下由服务设置为 `dev`           |

命令行参数：`mcp-server-azuredevops <organization> [-d 域列表] [-a interactive|azcli|env|envvar|pat] [-t tenant]`。在 GitHub Codespace 中默认认证方式为 `azcli`，其余环境默认为 `interactive`。

## 上下文文件索引

以下文件位于 `.asdm/contexts/`，按需逐个生成：

| 序号 | 文件                            | 内容                       | 状态   |
| ---- | ------------------------------- | -------------------------- | ------ |
| 1    | `index.md`                      | 工作区索引与导航（本文件） | 已生成 |
| 2    | `standard-project-structure.md` | 标准项目结构与组织方式     | 已生成 |
| 3    | `standard-coding-style.md`      | 编码规范与风格指南         | 已生成 |
| 4    | `data-models.md`                | 数据模型及其关系           | 已生成 |
| 5    | `deployment.md`                 | 部署配置与发布流程         | 已生成 |
| 6    | `api.md`                        | MCP 工具接口定义与示例数据 | 已生成 |
| 7    | `architecture.md`               | 系统架构与设计决策         | 已生成 |

## AI 模型使用指引

### 如何使用本上下文

1. 先阅读本索引，了解工作区结构与技术栈。
2. 根据当前任务查阅对应的上下文文件。
3. 遵循上述开发指南进行构建、测试与校验。
4. 与仓库中已有的模式和约定保持一致。

### 常见任务

- **新增工具**：在对应域的 `src/tools/*.ts` 中沿用现有 `*_TOOLS` 结构添加，遵守命名规范，并在 `docs/TOOLSET.md` 与测试中同步补充。
- **新增工具域**：在 `src/shared/domains.ts` 的 `Domain` 枚举中登记，并在 `src/tools.ts` 的 `configureAllTools` 中接入。
- **修改工具 Schema**：修改后运行 `npm test test/src/tool-schemas.test.ts`。
- **调整认证逻辑**：修改 `src/auth.ts` 或 `src/oauth.ts`，并运行 `test/src/pat-auth.test.ts`、`test/src/tools/auth.test.ts`。
- **升级依赖**：重点关注 Zod 与 MCP SDK 的版本变化，升级后运行全部测试。

### 参考文档

- `README.md`：项目概览、安装与域配置
- `CONTRIBUTING.md`：贡献流程、测试与调试说明
- `docs/TOOLSET.md`：全部工具的名称、参数与说明
- `docs/TOOL-NAME-VALIDATION.md`：工具命名规范
- `docs/TROUBLESHOOTING.md`、`docs/FAQ.md`、`docs/EXAMPLES.md`：故障排查、常见问题与示例

### 故障排查

- 构建失败：先检查 Node 版本（需 20 及以上）与 `npm install` 是否完整。
- 测试失败：确认是否修改了 Schema 或共享模块，并单独运行相关测试文件定位。
- 运行时无日志：检查 `LOG_LEVEL`，日志只出现在 `stderr`。
- 认证失败：确认认证方式与对应环境变量已正确设置。

## 版本历史

| 版本  | 日期       | 变更           | 作者            |
| ----- | ---------- | -------------- | --------------- |
| 1.0.0 | 2026-12-17 | 初始上下文创建 | Context Builder |

---

_本上下文文件由 Context Builder 工具集维护。工作区发生变化时，使用 `/asdm-context-update` 进行更新。_
