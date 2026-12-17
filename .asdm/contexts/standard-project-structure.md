# 标准项目结构

## 概述

本文档定义本工作区的项目结构，说明各目录与文件的职责、命名约定，以及新增代码时应放置的位置。本工作区是单个 npm 包的 TypeScript 项目（`@azure-devops/mcp`），采用"按工具域组织"的扁平结构，没有多包工作区，也没有分层架构目录。

## 项目结构

### 完整结构

```text
azure-devops-mcp/
├── .asdm/                          # ASDM 配置
│   ├── contexts/                   # AI 模型使用的上下文文件
│   ├── toolsets/                   # 已安装的 ASDM 工具集
│   └── workspace/                  # ASDM 工作区数据
├── .azuredevops/
│   └── pipelines/release.yml       # Azure Pipelines 发布定义
├── .codebuddy/                     # CodeBuddy 命令与技能
│   ├── commands/                   # 斜杠命令定义
│   └── skills/                     # 技能（context-loader、markdownlint、path-validator）
├── .devcontainer/
│   └── devcontainer.json           # 开发容器（TypeScript/Node 镜像 + Azure CLI）
├── .github/
│   ├── workflows/                  # GitHub Actions 工作流
│   ├── ISSUE_TEMPLATE/             # Issue 模板
│   ├── PULL_REQUEST_TEMPLATE.md    # PR 模板
│   ├── prompts/toolset.prompt.md   # 生成工具文档的提示词
│   ├── copilot-instructions.md     # Copilot 指引
│   ├── acl/ 与 CODEOWNERS          # 访问控制与代码所有者
│   └── dependabot.yml              # 依赖自动更新
├── .husky/
│   └── pre-commit                  # 提交前执行 npx lint-staged
├── .vscode/
│   └── mcp.json                    # 本地调试用的 MCP 客户端配置
├── docs/                           # 面向用户的文档
│   ├── TOOLSET.md                  # 本地服务器工具清单
│   ├── TOOL-NAME-VALIDATION.md     # 工具命名规范与校验机制
│   ├── GETTINGSTARTED.md           # 各客户端接入指南
│   ├── EXAMPLES.md                 # 使用示例
│   ├── FAQ.md                      # 常见问题
│   ├── TROUBLESHOOTING.md          # 故障排查
│   └── media/                      # 文档图片
├── eslint-rules/
│   └── tool-name-lint-rule.js      # 自定义 ESLint 规则：工具命名校验
├── scripts/
│   └── build-validate-tools.js     # 构建后校验工具名与参数名
├── src/                            # 生产源代码
│   ├── index.ts                    # 进程入口
│   ├── tools.ts                    # 工具注册中枢
│   ├── auth.ts                     # 认证器工厂与 PAT 拦截器
│   ├── oauth.ts                    # 交互式 OAuth 认证
│   ├── org-tenants.ts              # 组织租户查询
│   ├── logger.ts                   # 日志
│   ├── useragent.ts                # User-Agent 组装
│   ├── utils.ts                    # 通用函数与 API 版本常量
│   ├── prompts.ts                  # 提示词配置（当前未启用）
│   ├── version.ts                  # 版本号（由 prebuild 生成）
│   ├── shared/                     # 跨工具域共享模块
│   │   ├── domains.ts
│   │   ├── content-safety.ts
│   │   ├── tool-annotations.ts
│   │   ├── tool-schemas.ts
│   │   ├── tool-validation.ts
│   │   └── elicitations.ts
│   └── tools/                      # 各工具域的工具实现
│       ├── core.ts
│       ├── work.ts
│       ├── work-items.ts
│       ├── repositories.ts
│       ├── pipelines.ts
│       ├── pipelines.dto.ts
│       ├── test-plans.ts
│       ├── wiki.ts
│       ├── search.ts
│       ├── advanced-security.ts
│       └── auth.ts
├── test/                           # 测试代码
│   ├── src/                        # 与 src/ 对应的测试
│   │   ├── *.test.ts               # 针对	src/ 顶层与 shared/ 模块的测试
│   │   └── tools/                  # 针对工具域的测试
│   └── mocks/                      # 共享 mock 数据
│       ├── pipelines.ts
│       └── work-items.ts
├── dist/                           # 构建产物（git 忽略，随 npm 包发布）
├── coverage/                       # 测试覆盖率报告（git 忽略）
├── package.json                    # 依赖、脚本与包元数据
├── package-lock.json
├── tsconfig.json                   # TypeScript 编译配置
├── tsconfig.jest.json              # 测试专用 TypeScript 配置
├── jest.config.cjs                 # Jest 配置
├── eslint.config.mjs               # ESLint 配置
├── .prettierrc.json                # Prettier 配置
├── .prettierignore
├── .editorconfig
├── mcp.json                        # 本地 MCP 客户端配置示例
├── server.json                     # MCP 服务器元数据
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── SUPPORT.md
├── LICENSE.md
├── CODE_OF_CONDUCT.md
├── .gitignore / .gitattributes
└── package.json 中的 bin: mcp-server-azuredevops -> dist/index.js
```

### 目录职责

| 目录                 | 职责                                   | 修改注意事项                                      |
| -------------------- | -------------------------------------- | ------------------------------------------------- |
| `src/`（顶层）       | 进程启动、认证、日志等基础设施         | 除 `src/index.ts` 外，文件必须带 Microsoft 版权头 |
| `src/shared/`        | 被多个工具域复用的通用能力             | 放置前确认至少被两个域使用，否则留在域文件内      |
| `src/tools/`         | 按工具域划分的工具实现，每个域一个文件 | 新增工具的主要位置                                |
| `test/src/`          | 与 `src/` 结构一一对应的测试           | 新增源码文件必须同时新增对应测试                  |
| `test/mocks/`        | 被多个测试复用的 mock 数据             | 仅放共享数据，单一测试专用的 mock 写在测试文件内  |
| `docs/`              | 面向用户的文档                         | 工具有增删或参数变化时必须同步 `docs/TOOLSET.md`  |
| `scripts/`           | 构建辅助脚本                           | 仅放构建或校验用途的 Node 脚本                    |
| `eslint-rules/`      | 自定义 ESLint 规则                     | 修改后需运行 `npm run eslint` 验证                |
| `.github/workflows/` | CI/CD 定义                             | 修改后由 CI 自动验证                              |

## 源代码组织

### 按工具域组织

`src/tools/` 下每个文件对应一个工具域，域与文件的对应关系如下：

| 工具域（`Domain` 枚举值） | 实现文件                                     | 测试文件                                   |
| ------------------------- | -------------------------------------------- | ------------------------------------------ |
| `core`                    | `src/tools/core.ts`                          | `test/src/tools/core.test.ts`              |
| `work`                    | `src/tools/work.ts`                          | `test/src/tools/work.test.ts`              |
| `work-items`              | `src/tools/work-items.ts`                    | `test/src/tools/work-items.test.ts`        |
| `repositories`            | `src/tools/repositories.ts`                  | `test/src/tools/repositories.test.ts`      |
| `pipelines`               | `src/tools/pipelines.ts`、`pipelines.dto.ts` | `test/src/tools/pipelines.test.ts`         |
| `test-plans`              | `src/tools/test-plans.ts`                    | `test/src/tools/test-plan.test.ts`         |
| `wiki`                    | `src/tools/wiki.ts`                          | `test/src/tools/wiki.test.ts`              |
| `search`                  | `src/tools/search.ts`                        | `test/src/tools/search.test.ts`            |
| `advanced-security`       | `src/tools/advanced-security.ts`             | `test/src/tools/advanced-security.test.ts` |

例外：`src/tools/auth.ts` 不属于任何工具域，提供身份搜索等能力并被 `core` 域的 `core_get_identity_ids` 工具使用，对应测试为 `test/src/tools/auth.test.ts`。

### 工具域文件的标准写法

每个工具域文件遵循统一结构，新增域或工具时应照此编写：

```text
1. 版权头注释（两行，ESLint 强制）
2. import 语句（MCP SDK、WebApi、zod、共享模块）
3. const <域名大写>_TOOLS = { ... }   // 工具名常量，键为短名，值为带域前缀的完整工具名
4. 辅助函数（参数映射、过滤、错误提取等）
5. export function configure<域名>Tools(server, tokenProvider, connectionProvider, userAgentProvider)
   └── 通过 server.tool(...) 逐个注册工具
```

注册函数的固定签名为：

```ts
function configureXxxTools(server: McpServer, tokenProvider: () => Promise<string>, connectionProvider: () => Promise<WebApi>, userAgentProvider: () => string) {}
```

各域实际使用的参数数量略有差异：`work` 与 `advanced-security` 不需要 `userAgentProvider`。新写的域按实际需要传参，并在 `src/tools.ts` 的 `configureAllTools` 中以 `configureIfDomainEnabled` 接入。

### 模块依赖方向

```mermaid
flowchart TD
    index["src/index.ts"] --> tools["src/tools.ts"]
    index --> auth["src/auth.ts"]
    index --> oauth["src/oauth.ts"]
    index --> logger["src/logger.ts"]
    index --> domains["src/shared/domains.ts"]
    tools --> toolsDir["src/tools/*.ts"]
    toolsDir --> shared["src/shared/*"]
    toolsDir --> toolsAuth["src/tools/auth.ts"]
    toolsDir --> auth
    shared --> logger
    auth --> logger
    auth --> oauth
```

规则：

- 入口 `src/index.ts` 只做参数解析、认证初始化和启动，不包含工具逻辑。
- `src/tools.ts` 只负责注册与包装，不实现具体工具。
- `src/tools/*.ts` 之间除复用 `src/tools/auth.ts` 外互不引用。
- `src/shared/*` 不得依赖 `src/tools/*`。

### 导入约定

- 源代码统一使用相对路径导入，并带 `.js` 后缀（ESM + `Node16` 模块解析），例如 `import { elicitProject } from "../shared/elicitations.js";`。
- `tsconfig.json` 中定义了 `@modules/*`、`@tools/*`、`@config/*`、`@utils` 路径别名，但当前代码未使用，新代码不要引入。
- 测试代码通过 `../../../src/...` 相对路径导入被测模块，可省略 `.js` 后缀（`jest.config.cjs` 的 `moduleNameMapper` 会处理）。
- 测试使用 `@jest/globals` 中的 `describe`、`expect`、`it`。

## 命名约定

### 文件与目录

- 目录名使用 kebab-case：`.azuredevops/`、`eslint-rules/`、`.devcontainer/`
- 源文件使用 kebab-case，并以用途为后缀：`work-items.ts`、`test-plans.ts`、`tool-annotations.ts`
- 工具域文件名与 `Domain` 枚举值一致（如 `advanced-security.ts` 对应 `advanced-security`）
- 数据传输对象放在同目录的 `<域名>.dto.ts` 文件中（如 `pipelines.dto.ts`）
- 测试文件以 `.test.ts` 结尾，与被测文件同名（唯一例外是 `test-plan.test.ts` 对应 `test-plans.ts`）
- mock 文件放在 `test/mocks/`，以被模拟的域命名

### 代码标识符

- 工具名常量使用大写蛇形加 `_TOOLS` 后缀：`CORE_TOOLS`、`WORKITEM_TOOLS`
- 工具注册函数使用 `configure<域名>Tools` 的形式：`configureCoreTools`、`configurePipelineTools`
- 工具名为 `<域前缀>_<动作>`，例如 `core_list_projects`、`wit_work_item`，具体规则见 `docs/TOOL-NAME-VALIDATION.md`

## 配置文件说明

| 文件                              | 用途                                                                  |
| --------------------------------- | --------------------------------------------------------------------- |
| `package.json`                    | 依赖、npm 脚本、`bin` 入口、lint-staged 配置                          |
| `tsconfig.json`                   | 编译配置：`strict`、`ES2022`、`Node16`，输出到 `dist/`                |
| `tsconfig.jest.json`              | 测试编译配置，启用 `isolatedModules` 并使用 CommonJS                  |
| `jest.config.cjs`                 | 测试根目录为 `test/`，匹配 `*.test.ts` 与 `*.spec.ts`，覆盖率阈值 40% |
| `eslint.config.mjs`               | `typescript-eslint` 推荐与严格规则、版权头规则、自定义工具名规则      |
| `.prettierrc.json`                | 格式化规则（2 空格缩进、双引号、行宽 200）                            |
| `.editorconfig`                   | 编辑器基础格式（UTF-8、LF、2 空格缩进）                               |
| `mcp.json`                        | 本地 stdio 调试配置，启动时提示输入组织名                             |
| `server.json`                     | MCP 服务器元数据，声明 npm 包与远程服务地址                           |
| `.devcontainer/devcontainer.json` | 开发容器：TypeScript/Node 镜像、Node 与 Azure CLI 特性                |

本仓库没有按环境划分的配置目录，运行时配置全部来自命令行参数和环境变量。

## 新增代码的放置规则

| 要新增的内容               | 放置位置                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| 某个现有域的新工具         | 对应的 `src/tools/<域>.ts`，并更新 `docs/TOOLSET.md`                                                  |
| 新的工具域                 | 新建 `src/tools/<域>.ts`，在 `src/shared/domains.ts` 的 `Domain` 枚举中登记，并在 `src/tools.ts` 接入 |
| 多个域共用的能力           | `src/shared/`，并新增 `test/src/<模块名>.test.ts`                                                     |
| 日期等共享 Schema          | `src/shared/tool-schemas.ts`                                                                          |
| 单个域专用的大型类型或 DTO | `src/tools/<域>.dto.ts`                                                                               |
| 启动参数或认证方式         | `src/index.ts` 与 `src/auth.ts`                                                                       |
| 共享测试数据               | `test/mocks/`                                                                                         |
| 用户文档                   | `docs/`，并在 `README.md` 中添加链接                                                                  |

## 不应放入仓库的内容

- `dist/`、`coverage/`、`node_modules/`：构建与测试产物，已被 `.gitignore` 忽略
- `.env*` 文件与任何令牌：已被 `.gitignore` 忽略，凭据只通过环境变量提供
- 日志文件（`logs/`、`*.log`）
- `.codebuddy/` 与 `.asdm/` 中的会话数据属于工具配置，不属于发布内容（`npm` 包只发布 `dist/`）

## 最佳实践

### 模块化

- 每个工具域文件自包含，域之间不互相引用。
- 工具实现对 Azure DevOps REST API 做轻量封装，不在服务器内做高层推理。

### 可维护性

- 源码与测试目录结构保持一一对应，便于定位。
- 工具名通过 `*_TOOLS` 常量集中管理，避免硬编码字符串散落各处。
- `src/version.ts` 由 `prebuild` 脚本生成并纳入版本控制，不要手动编辑。

### 工具集成

- 修改 `src/tools/*.ts` 后运行 `npm run validate-tools` 与 `npm run eslint`，确保工具名和参数名合规。
- 提交时 `pre-commit` 钩子会自动运行 `npm run format`。

## 与通用模板的差异

本仓库是单一用途的 CLI/MCP 服务，相比通用项目结构模板有以下差异，属有意设计：

- 测试放在仓库根目录的 `test/` 下，而不是 `src/test/`
- 没有 `config/`、`docker/` 目录，也没有分层架构（controller/service/repository）目录
- 没有按环境划分的配置，配置通过命令行参数和环境变量提供

---

_本上下文文件由 Context Builder 工具集维护。工作区结构发生变化时，使用 `/asdm-context-update` 进行更新。_
