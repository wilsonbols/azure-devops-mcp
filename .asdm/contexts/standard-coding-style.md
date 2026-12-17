# 标准编码风格

## 概述

本文档定义本工作区的编码规范与风格约定，覆盖 TypeScript 源代码、MCP 工具定义、错误处理、日志和测试。文中的规则均来自仓库当前的强制配置（Prettier、ESLint、`tsc`）或代码库中已有的统一写法。

## 通用原则

### 可读性优先

- 变量、函数和类使用能表达意图的名称。
- 工具的描述文本面向 AI Agent 编写，需要明确说明参数何时必填、有哪些取值。

### 一致性

- 新增工具必须与同域文件中已有工具的写法保持一致。
- 共享能力优先复用 `src/shared/` 与 `src/utils.ts` 中已有的函数，不要重复实现。

### 可维护性

- 每个工具域文件自包含，域之间不互相引用。
- 工具只对 Azure DevOps REST API 做薄封装，高层推理交给调用方 Agent。

## 格式化规则

格式由 Prettier 强制（配置见 `.prettierrc.json` 与 `.editorconfig`），CI 通过 `npm run format-check` 校验，提交时 `pre-commit` 钩子自动执行 `npm run format`。

| 规则                      | 取值                                  |
| ------------------------- | ------------------------------------- |
| 缩进                      | 2 个空格，不使用 Tab                  |
| 引号                      | 双引号（`singleQuote: false`）        |
| 分号                      | 语句末尾加分号                        |
| 行宽                      | 每行最多 200 字符                     |
| 尾随逗号                  | 采用 `es5` 规则                       |
| 换行符                    | LF                                    |
| 文件编码                  | UTF-8                                 |
| 箭头函数参数              | 始终加括号（`arrowParens: "always"`） |
| 对象字面量大括号空格      | 保留（`{ a: 1 }`）                    |
| 多行 JSX/对象的大括号位置 | 与末行同行（`bracketSameLine: true`） |

不要手工调整格式，直接运行 `npm run format`。

## Lint 规则

ESLint 配置见 `eslint.config.mjs`：

- 基础规则集：`typescript-eslint` 的 `recommended`、`strict`、`stylistic`
- `@typescript-eslint/no-explicit-any` 已关闭，允许使用 `any`，但仍应优先使用明确类型
- `src/**/*.ts`（`src/index.ts` 除外）必须包含版权头，否则 `header/header` 报错
- `src/tools/*.ts` 启用自定义规则 `custom/validate-tool-names`，工具名不合规时报错
- `dist/`、`coverage/`、`src/version.ts` 不参与 Lint

## 版权头

`src/` 下除 `src/index.ts` 外的每个 TypeScript 文件，前两行必须是：

```ts
// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.
```

测试文件同样带有这两行。

## 命名约定

### 代码标识符

| 对象                 | 风格                   | 示例                                                                                                                  |
| -------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 变量与函数           | camelCase              | `resolvedProject`、`filterProjectsByName`                                                                             |
| 类、接口、类型、枚举 | PascalCase             | `DomainsManager`、`ValidationResult`、`Domain`                                                                        |
| 常量                 | UPPER_SNAKE_CASE       | `CORE_TOOLS`、`ALL_DOMAINS`（`src/utils.ts` 中已有 `apiVersion` 等少量常量为 camelCase，沿用原样）                    |
| 枚举成员             | UPPER_SNAKE_CASE       | `Domain.WORK_ITEMS`                                                                                                   |
| 工具名常量对象       | `<域名大写>_TOOLS`     | `REPO_TOOLS`、`WORKITEM_TOOLS`                                                                                        |
| 工具注册函数         | `configure<域名>Tools` | `configureCoreTools`                                                                                                  |
| 私有成员             | 两种写法并存           | `DomainsManager` 用 `private enabledDomains`，`UserAgentComposer` 用 `private _userAgent`；修改已有类时沿用该类的写法 |

### 文件名

见 `standard-project-structure.md` 的"命名约定"一节：源文件使用 kebab-case，测试文件以 `.test.ts` 结尾。

### MCP 工具名与参数名

工具名和参数名必须匹配 `^[a-zA-Z0-9_.-]{1,64}$`（校验逻辑在 `src/shared/tool-validation.ts`）。

- 工具名以域前缀开头，使用下划线分隔，例如 `core_list_projects`、`wit_work_item_write`
- 参数名超过 32 个字符时，`npm run validate-tools` 会给出警告，应考虑缩短
- 完整规则见 `docs/TOOL-NAME-VALIDATION.md`

### 注释与文案语言

代码、标识符、注释、JSDoc、工具描述、日志和错误信息统一使用英文，与现有代码库保持一致。

## TypeScript 规则

编译配置见 `tsconfig.json`：`strict: true`，目标 `ES2022`，模块体系 `Node16`。

### 类型

- 开启 `strict` 模式，不允许隐式 `any`。
- 优先使用 `azure-devops-node-api` 提供的接口类型（如 `ProjectInfo`、`GitPullRequest`），类型导入使用 `import type`。
- 字符串与枚举的转换使用 `src/utils.ts` 中的 `mapStringToEnum`、`mapStringArrayToEnum`、`getEnumKeys`，不要手写映射表。
- 跨域共享的 Schema 放在 `src/shared/tool-schemas.ts`。

### 模块

- 源代码为 ESM，相对导入必须带 `.js` 后缀：`import { elicitProject } from "../shared/elicitations.js";`
- 不使用 `tsconfig.json` 中的路径别名（当前代码未使用）。
- 具名导出使用 `export { a, b };` 或 `export function`，与所在文件的现有写法保持一致。

## MCP 工具定义规范

### 工具结构

每个工具通过 `server.tool(名称, 描述, 参数 Schema, 回调)` 注册，完整写法如下：

```ts
const listProjectsTool = server.tool(
  CORE_TOOLS.list_projects,
  "Retrieve a list of projects in your Azure DevOps organization.",
  {
    project: z.string().optional().describe("The name or ID of the Azure DevOps project. Reuse from prior context if already known."),
    top: z.coerce.number().optional().describe("The maximum number of projects to return. Defaults to 100."),
  },
  async ({ project, top }) => {
    try {
      // 调用 Azure DevOps API 并返回结果
    } catch (error) {
      // 统一错误处理，见下文
    }
  }
);
listProjectsTool.update({ title: "List projects" });
```

### 描述文本

- 工具描述以动词开头的完整句子书写，说明工具的用途。
- 标题（`update({ title })`）使用句首大写的动词短语，例如 `List projects`、`Get builds`。
- 每个参数都通过 `.describe()` 说明含义、是否必填和默认值。
- 未提供必填项目或团队时，在描述中说明会出现选择提示。

### 参数 Schema

- 使用 Zod 4 定义，枚举值用 `z.enum([...])`，并在描述中列出全部选项。
- 数值参数使用 `z.coerce.number()`，默认值使用 `.default()`；默认值需要经过转换并保留在输入 Schema 中时使用 `.prefault()`。
- 日期参数复用 `src/shared/tool-schemas.ts` 中的 `dateInputSchema`，不要直接使用 `z.coerce.date()`。
- 断言 JSON Schema 输出时使用 `z.toJSONSchema(schema, { io: "input", target: "draft-7" })`，不要使用仅支持 Zod 3 的 `zod-to-json-schema`。

### 工具注解

每个工具都必须在 `src/shared/tool-annotations.ts` 的 `TOOL_ANNOTATIONS` 中登记注解。未登记的工具在注册时会直接抛出 `Missing MCP annotations for tool` 错误。

| 注解类型                | 适用场景                       | 取值                                                                     |
| ----------------------- | ------------------------------ | ------------------------------------------------------------------------ |
| `READ_ONLY_ANNOTATIONS` | 只读工具                       | `readOnlyHint: true`、`destructiveHint: false`、`idempotentHint: true`   |
| `ADDITIVE_ANNOTATIONS`  | 只新增、不覆盖或删除数据的工具 | `readOnlyHint: false`、`destructiveHint: false`、`idempotentHint: false` |
| `MUTATING_ANNOTATIONS`  | 会修改或删除数据的工具         | `readOnlyHint: false`、`destructiveHint: true`、`idempotentHint: false`  |

三类注解的 `openWorldHint` 均为 `true`。

### 内容安全

工具响应统一由 `src/tools.ts` 自动包装，工具实现中不需要手动处理：

- 工具返回的文本内容会被 `wrapExternalToolResponse` 标记为不可信内容（Spotlighting）。
- 工具回调只需返回普通的 `{ content: [{ type: "text", text: "..." }] }`。
- 如需在工具内部主动包装，使用 `createExternalContentResponse`，它不会被重复包装。

## 错误处理

### 工具回调

工具回调的整个函数体用 `try-catch` 包裹，捕获错误后不抛出异常，而是返回带 `isError: true` 的结果：

```ts
try {
  // 调用 Azure DevOps API
} catch (error) {
  const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";

  return {
    content: [{ type: "text", text: `Error fetching project teams: ${errorMessage}` }],
    isError: true,
  };
}
```

- 错误信息格式为 `Error <动作>: <原因>`。
- 未找到数据时返回说明性文本，并按需设置 `isError: true`。
- 预期的输入校验失败（如未知枚举值）直接抛出 `Error`，由回调的 `catch` 统一转换。

### 用户取消输入

通过 `elicitProject`、`elicitTeam` 向用户征集输入时，按以下方式处理取消：

```ts
const result = await elicitProject(server, connection, "Select the Azure DevOps project to list teams for.");
if ("response" in result) return result.response;
const resolvedProject = result.resolved;
```

`result` 含 `response` 属性表示用户取消或没有可选项，直接返回该响应；否则从 `resolved` 取得用户选择的值。

### 认证与安全

- PAT 只能发送到 `dev.azure.com`、`vssps.dev.azure.com`、`almsearch.dev.azure.com` 或 `*.visualstudio.com`，该限制由 `src/auth.ts` 中的请求拦截器强制执行。
- 不要在日志或错误信息中输出令牌。

## 日志

使用 `src/logger.ts` 导出的 `logger`（winston），日志自动输出到 `stderr`。

- 不要使用 `console.log`，任何内容都不能写入 `stdout`，否则会破坏 `stdio` 协议。
- 日志级别通过环境变量 `LOG_LEVEL` 设置，可用值为 `verbose`、`debug`、`info`、`warning`、`error`，默认为 `info`。
- 日志信息使用英文，可附带结构化上下文对象：`logger.info("Starting Azure DevOps MCP Server", { organization, version });`
- 认证相关的敏感操作只记录"已获取令牌"这类事实，不记录令牌内容。

## 注释规范

### 何时写注释

- 导出的函数、类和常量使用 JSDoc 说明用途、参数与返回值。
- 解释"为什么这样做"，而不是重复代码本身。
- 非直观的变通方案需要注明原因。
- 临时跳过 Lint 规则时写明原因：`// eslint-disable-next-line @typescript-eslint/no-unused-vars`

### 注释风格

```ts
/**
 * Parses domains input from string or array to a normalized array of strings
 * @param domainsInput - Domains input to parse
 * @returns Normalized array of domain strings
 */
```

- JSDoc 使用英文，包含 `@param` 和 `@returns`。
- 行内注释使用 `//`，置于被说明代码的上方。
- 复杂逻辑（如枚举转换、流式响应解析）添加行内注释。

## 测试规范

### 测试框架与配置

- 使用 Jest 30 + `ts-jest`，配置见 `jest.config.cjs` 与 `tsconfig.jest.json`。
- 测试文件放在 `test/src/` 下，与 `src/` 的目录结构一一对应，以 `.test.ts` 结尾。
- 从 `@jest/globals` 导入 `describe`、`expect`、`it`。
- 全局覆盖率为分支、函数、行、语句各 40%，低于阈值测试失败。

### 测试结构

```ts
describe("configureCoreTools", () => {
  let server: McpServer;
  let mockCoreApi: { getProjects: jest.Mock; getTeams: jest.Mock };

  beforeEach(() => {
    server = { tool: jest.fn().mockReturnValue({ update: jest.fn() }), server: { elicitInput: jest.fn() } } as unknown as McpServer;
    mockCoreApi = { getProjects: jest.fn(), getTeams: jest.fn() };
  });

  describe("list_projects tool", () => {
    it("should call getProjects API with the correct parameters and return the expected result", async () => {
      configureCoreTools(server, tokenProvider, connectionProvider, userAgentProvider);
      const call = (server.tool as jest.Mock).mock.calls.find(([toolName]) => toolName === "core_list_projects");
      const handler = call[3];

      mockCoreApi.getProjects.mockResolvedValue([]);

      const result = await handler({});

      expect(mockCoreApi.getProjects).toHaveBeenCalled();
    });
  });
});
```

- 顶层 `describe` 以被测的配置函数命名，内层 `describe` 以 `<工具名> tool` 命名。
- 测试用例名以 `should` 开头，描述预期行为。
- MCP Server 用手写的 mock 对象代替：`tool` 是返回 `{ update: jest.fn() }` 的 `jest.fn()`。
- 工具回调通过 `mock.calls.find(([toolName]) => toolName === "...")` 取得，再直接调用。
- `connectionProvider` 返回带有 `getXxxApi` 方法的 mock 连接。
- 多个测试共用的 mock 数据放在 `test/mocks/`。

### 必须覆盖的场景

- 工具已注册到服务器。
- 调用 Azure DevOps API 时参数正确。
- 正常返回结果的内容。
- API 抛出错误时返回 `isError: true`。
- 用户取消输入时返回取消响应。

### Schema 测试

修改工具 Schema 或升级 Zod、MCP SDK 后，必须运行 `test/src/tool-schemas.test.ts`。该测试在不访问 Azure DevOps 的情况下执行真实的 MCP 工具发现与调用。

## 文档同步

以下场景必须同步更新文档：

| 变更                     | 需要更新的文档                         |
| ------------------------ | -------------------------------------- |
| 新增、删除或重命名工具   | `docs/TOOLSET.md`                      |
| 修改工具参数             | `docs/TOOLSET.md`                      |
| 新增命令行参数或环境变量 | `README.md`、`docs/TROUBLESHOOTING.md` |
| 修改启动或调试方式       | `CONTRIBUTING.md`                      |

## 提交前检查

| 检查项             | 命令                                     | 执行时机                  |
| ------------------ | ---------------------------------------- | ------------------------- |
| 格式化             | `npm run format`                         | `pre-commit` 钩子自动执行 |
| Lint               | `npm run eslint`                         | CI                        |
| 格式校验           | `npm run format-check`                   | CI                        |
| 构建               | `npm run build`                          | CI                        |
| 工具名与参数名校验 | `npm run validate-tools`                 | CI                        |
| 单元测试           | `npm test`                               | CI                        |
| 类型检查           | 包含在 `npm run validate-tools` 和构建中 | CI                        |

CI 使用 Node.js 24，并会通过 `npx` 验证服务器可以启动。

## 代码评审要点

1. 功能：工具行为与描述一致，参数校验正确。
2. 一致性：是否符合同域已有工具的写法。
3. 安全：工具注解是否正确，令牌与 `stdout` 是否被正确处理。
4. 测试：是否覆盖正常、错误和取消三类场景。
5. 文档：`docs/TOOLSET.md` 是否同步更新。
6. 范围：变更是否保持简单聚焦（`CONTRIBUTING.md` 要求 PR 范围简单，且重要变更需先提 Issue）。

---

_本上下文文件由 Context Builder 工具集维护。工作区编码规范发生变化时，使用 `/asdm-context-update` 进行更新。_
